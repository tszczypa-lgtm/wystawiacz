\set ON_ERROR_STOP on
create or replace function pg_temp.check(ok boolean, message text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'FAILED: %',message; end if; end $$;
do $$
declare
  a uuid := '00000000-0000-4000-8000-000000000011';
  b uuid := '00000000-0000-4000-8000-000000000012';
  d uuid := '00000000-0000-4000-8000-000000000013';
  h text := repeat('d',64); r jsonb; first_job jsonb; second_job jsonb; third_job jsonb; reclaimed jsonb;
begin
  insert into auth.users(id) values(a),(b);
  insert into public.customer_accounts(owner_id,suspended) values(a,false),(b,false);
  perform public.local_photo_queue('register',a,h,d);
  perform pg_temp.check(public.local_photo_lanes('status',a)->>'parallelism'='1','default stays single');
  perform pg_temp.check(public.local_photo_lanes('claim',null,repeat('e',64),d,'{"slot":"gpu-1"}')->>'error'='unauthorized','lane capability checked');
  r := public.local_photo_lanes('claim',null,h,d,'{"slot":"gpu-2","model":"vision"}');
  perform pg_temp.check(r->'job'='null'::jsonb and r->>'parallelism'='1','second lane requires opt-in');
  perform public.local_photo_lanes('configure',a,null,null,'{"parallelism":2}');
  perform pg_temp.check(public.local_photo_lanes('configure',a,null,null,'{"parallelism":3}')->>'error'='action','maximum two');
  perform public.local_photo_lanes('configure',b,null,null,'{"parallelism":1}');
  perform pg_temp.check(public.local_photo_lanes('status',a)->>'parallelism'='2','other owner cannot change device');
  for i in 1..3 loop
    perform public.local_photo_queue('enqueue',a,null,null,gen_random_uuid(),'{"image":"photo","imageHash":"hash"}');
  end loop;
  first_job := public.local_photo_lanes('claim',null,h,d,'{"slot":"gpu-1","model":"vision"}')->'job';
  second_job := public.local_photo_lanes('claim',null,h,d,'{"slot":"gpu-2","model":"vision"}')->'job';
  perform pg_temp.check(first_job->>'id' is not null and second_job->>'id' is not null and first_job->>'id'<>second_job->>'id','two distinct leases');
  perform pg_temp.check((select count(*)=2 from public.local_photo_jobs where device_id=d and state='leased'),'exactly two active');
  perform pg_temp.check(public.local_photo_lanes('claim',null,h,d,'{"slot":"gpu-1"}')->'job'='null'::jsonb,'duplicate lane cannot overclaim');
  perform pg_temp.check(public.local_photo_queue('claim',null,h,d)->'job'='null'::jsonb,'legacy worker respects active leases');
  perform pg_temp.check(public.local_photo_lanes('configure',a,null,null,'{"parallelism":1}')->>'error'='busy','no mode change mid-queue');
  r := public.local_photo_queue('finish',null,h,d,(second_job->>'id')::uuid,jsonb_build_object('lease',first_job->>'lease','failed',false,'result','{}'::jsonb));
  perform pg_temp.check(r->>'error'='conflict','cannot mix photo leases');
  perform public.local_photo_queue('finish',null,h,d,(second_job->>'id')::uuid,jsonb_build_object('lease',second_job->>'lease','failed',false,'result','{}'::jsonb));
  third_job := public.local_photo_lanes('claim',null,h,d,'{"slot":"gpu-2","model":"vision"}')->'job';
  perform pg_temp.check(third_job->>'id' is not null and third_job->>'id'<>first_job->>'id','free lane receives next photo');
  update public.local_photo_jobs set lease_until=now()-interval '1 second' where id=(first_job->>'id')::uuid;
  reclaimed := public.local_photo_lanes('claim',null,h,d,'{"slot":"gpu-1","model":"vision"}')->'job';
  perform pg_temp.check(reclaimed->>'id'=first_job->>'id' and reclaimed->>'lease'<>first_job->>'lease','expired job gets new lease');
  r := public.local_photo_queue('finish',null,h,d,(first_job->>'id')::uuid,jsonb_build_object('lease',first_job->>'lease','failed',false,'result','{}'::jsonb));
  perform pg_temp.check(r->>'error'='conflict','late result rejected');
  perform public.local_photo_queue('finish',null,h,d,(reclaimed->>'id')::uuid,jsonb_build_object('lease',reclaimed->>'lease','failed',false,'result','{}'::jsonb));
  perform public.local_photo_queue('finish',null,h,d,(third_job->>'id')::uuid,jsonb_build_object('lease',third_job->>'lease','failed',false,'result','{}'::jsonb));
  perform pg_temp.check((select count(*)=0 from public.local_photo_jobs where device_id=d and image is not null),'all completed images deleted');
  perform public.local_photo_lanes('configure',a,null,null,'{"parallelism":1}');
  perform pg_temp.check(public.local_photo_lanes('status',a)->>'parallelism'='1','rollback without token rotation');
  perform pg_temp.check(not has_function_privilege('authenticated','public.local_photo_lanes(text,uuid,text,uuid,jsonb)','execute'),'browser cannot bypass API');
  perform pg_temp.check(not has_function_privilege('anon','public.local_photo_lanes(text,uuid,text,uuid,jsonb)','execute'),'anonymous lane denied');
end $$;
select 'Parallel local photo SQL checks passed' as result;
