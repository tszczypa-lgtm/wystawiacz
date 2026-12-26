\set ON_ERROR_STOP on
create or replace function pg_temp.check(ok boolean, message text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'FAILED: %',message; end if; end $$;

do $$
declare
  a uuid := '00000000-0000-4000-8000-000000000001';
  b uuid := '00000000-0000-4000-8000-000000000002';
  d uuid := '00000000-0000-4000-8000-000000000003';
  d2 uuid := '00000000-0000-4000-8000-000000000004';
  job uuid := '00000000-0000-4000-8000-000000000005';
  h text := repeat('a',64); r jsonb; claimed jsonb; old_lease text; new_lease text;
begin
  insert into auth.users(id) values(a),(b);
  insert into public.customer_accounts(owner_id,suspended) values(a,false),(b,false);
  perform public.local_photo_queue('register',a,h,d);
  perform pg_temp.check((public.local_photo_queue('enqueue',a,null,null,job,'{"image":"photo","imageHash":"hash"}')->>'error')='offline','offline no enqueue');
  perform pg_temp.check((public.local_photo_queue('claim',null,repeat('b',64),d)->>'error')='unauthorized','wrong token');
  perform public.local_photo_queue('claim',null,h,d,null,'{"model":"vision"}');
  r := public.local_photo_queue('enqueue',a,null,null,job,'{"image":"photo","imageHash":"hash"}');
  perform pg_temp.check(r->>'state'='queued','enqueue');
  r := public.local_photo_queue('enqueue',a,null,null,job,'{"image":"changed","imageHash":"changed"}');
  perform pg_temp.check(r->>'error'='conflict','id reuse with different image');
  r := public.local_photo_queue('read',b,null,null,job);
  perform pg_temp.check(r->>'error'='missing','cross owner read');
  perform public.local_photo_queue('cancel',b,null,null,job);
  perform pg_temp.check(exists(select 1 from public.local_photo_jobs where id=job),'cross owner delete denied');
  claimed := public.local_photo_queue('claim',null,h,d,null,'{"model":"vision"}')->'job'; old_lease := claimed->>'lease';
  perform pg_temp.check(claimed->>'image'='photo','claim returns image');
  perform pg_temp.check(public.local_photo_queue('claim',null,h,d)->'job'='null'::jsonb,'one active lease');
  update public.local_photo_jobs set lease_until=now()-interval '1 second' where id=job;
  claimed := public.local_photo_queue('claim',null,h,d)->'job'; new_lease := claimed->>'lease';
  perform pg_temp.check(old_lease<>new_lease,'new claim invalidates old lease');
  r := public.local_photo_queue('finish',null,h,d,job,jsonb_build_object('lease',old_lease,'failed',false,'result','{}'::jsonb));
  perform pg_temp.check(r->>'error'='conflict','stale worker result rejected');
  r := public.local_photo_queue('finish',null,h,d,job,jsonb_build_object('lease',new_lease,'failed',false,'result','{"numbers":[]}'::jsonb));
  perform pg_temp.check(r->>'saved'='true','finish');
  perform pg_temp.check((select image is null and state='done' from public.local_photo_jobs where id=job),'image removed after result');
  perform public.local_photo_queue('finish',null,h,d,job,jsonb_build_object('lease',new_lease,'failed',false,'result','{"overwrite":true}'::jsonb));
  perform pg_temp.check((select not(result ? 'overwrite') from public.local_photo_jobs where id=job),'result ack retry does not overwrite');
  for i in 1..5 loop
    perform public.local_photo_queue('enqueue',a,null,null,gen_random_uuid(),'{"image":"photo","imageHash":"hash"}');
  end loop;
  perform pg_temp.check(public.local_photo_queue('enqueue',a,null,null,gen_random_uuid(),'{"image":"photo","imageHash":"hash"}')->>'error'='busy','bounded queue');
  perform public.local_photo_queue('register',a,repeat('b',64),d2);
  perform pg_temp.check(not exists(select 1 from public.local_photo_jobs where owner_id=a),'rotation clears pending images');
  perform pg_temp.check(public.local_photo_queue('claim',null,h,d)->>'error'='unauthorized','old credential revoked');
  update public.customer_accounts set suspended=true where owner_id=a;
  perform pg_temp.check(public.local_photo_queue('claim',null,repeat('b',64),d2)->>'error'='unauthorized','suspension enforced for worker');
  update public.customer_accounts set suspended=false where owner_id=a;
  perform public.local_photo_queue('claim',null,repeat('b',64),d2);
  perform public.local_photo_queue('enqueue',a,null,null,job,'{"image":"photo","imageHash":"hash"}');
  update public.local_photo_jobs set expires_at=now()-interval '1 second';
  perform public.local_photo_queue('cleanup');
  perform pg_temp.check(not exists(select 1 from public.local_photo_jobs),'TTL deletes images');
  perform pg_temp.check(not has_function_privilege('authenticated','public.local_photo_queue(text,uuid,text,uuid,uuid,jsonb)','execute'),'browser cannot call RPC');
  perform pg_temp.check(not has_table_privilege('anon','public.local_photo_jobs','select'),'anonymous cannot read images');
  perform pg_temp.check(not has_table_privilege('authenticated','public.local_photo_devices','select'),'no token digest listing');
  insert into public.local_photo_jobs(id,owner_id,device_id,state,image_hash)
    select gen_random_uuid(),a,d2,'done',repeat('c',64) from generate_series(1,30);
  perform pg_temp.check(public.local_photo_queue('enqueue',a,null,null,gen_random_uuid(),'{"image":"photo","imageHash":"hash"}')->>'error'='busy','per-minute enqueue budget');
  perform public.local_photo_queue('revoke',a);
  perform pg_temp.check(not exists(select 1 from public.local_photo_devices where owner_id=a),'revoke');
end $$;
select 'Local photo AI SQL checks passed' as result;
