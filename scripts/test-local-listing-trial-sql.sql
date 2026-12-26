\set ON_ERROR_STOP on
create or replace function pg_temp.check(ok boolean,message text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'FAILED: %',message;end if;end;$$;
do $$
declare a uuid:='10000000-0000-4000-8000-000000000001';b uuid:='10000000-0000-4000-8000-000000000002';
 d uuid:='10000000-0000-4000-8000-000000000003';d2 uuid:='10000000-0000-4000-8000-000000000004';
 j uuid:='10000000-0000-4000-8000-000000000005';j2 uuid:='10000000-0000-4000-8000-000000000006';r jsonb;l text;old text;h text:=repeat('c',64);
begin
 insert into auth.users(id) values(a),(b);
 insert into public.customer_accounts(owner_id,suspended) values(a,false),(b,false);
 perform public.local_photo_queue('register',a,h,d);
 perform public.local_photo_queue('register',b,repeat('36',32),d2);
 perform pg_temp.check(public.local_draft_queue('status',a)->>'enabled'='false','disabled by default');
 perform pg_temp.check(public.local_draft_queue('claim',null,h,d)->>'error'='disabled','existing OCR token has no draft access before consent');
 perform public.local_draft_queue('configure',a,null,null,null,'{"enabled":true}');
 perform public.local_draft_queue('configure',b,null,null,null,'{"enabled":true}');
 perform pg_temp.check(public.local_draft_queue('claim',null,repeat('a',64),d)->>'error'='unauthorized','wrong worker token');
 perform public.local_draft_queue('claim',null,h,d,null,'{"model":"text"}');
 r:=public.local_draft_queue('enqueue',a,null,null,j,'{"input":{"input":{"comment":"one"},"labels":[]},"hash":"one"}');
 perform pg_temp.check(r->>'state'='queued','draft enqueue');
 perform pg_temp.check(public.local_draft_queue('enqueue',a,null,null,j,'{"hash":"other"}')->>'error'='conflict','id reuse hash mismatch');
 perform pg_temp.check(public.local_draft_queue('read',b,null,null,j)->>'error'='missing','cross owner read denied');
 perform public.local_draft_queue('cancel',b,null,null,j);
 perform pg_temp.check(exists(select 1 from public.local_draft_jobs where id=j),'cross owner delete denied');
 perform pg_temp.check(public.local_draft_queue('enqueue',a,null,null,j2,'{"input":{},"hash":"two"}')->>'error'='busy','one active draft');
 r:=public.local_draft_queue('claim',null,h,d)->'job';l:=r->>'lease';old:=l;
 perform pg_temp.check(r->'payload'->'input'->>'comment'='one','worker receives selected payload only');
 perform pg_temp.check(public.local_draft_queue('claim',null,h,d)->'job'='null'::jsonb,'one lease');
 update public.local_draft_jobs set lease_until=now()-interval '1 second' where id=j;
 r:=public.local_draft_queue('claim',null,h,d)->'job';l:=r->>'lease';
 perform pg_temp.check(old<>l,'expired lease replaced');
 perform pg_temp.check(public.local_draft_queue('finish',null,h,d,j,jsonb_build_object('lease',old,'failed',false,'result','{}'::jsonb))->>'error'='conflict','old lease cannot finish');
 perform pg_temp.check(public.local_draft_queue('inspect',null,h,d,j,jsonb_build_object('lease',l))->'payload'->'input'->>'comment'='one','server validates against stored context');
 perform public.local_draft_queue('finish',null,h,d,j,jsonb_build_object('lease',l,'failed',false,'result','{"proposal":{}}'::jsonb));
 perform pg_temp.check((select payload is null from public.local_draft_jobs where id=j),'context removed after finish');
 perform pg_temp.check(public.local_draft_queue('inspect',null,h,d,j,jsonb_build_object('lease',l))->>'saved'='true','lost acknowledgement idempotent');
 perform public.local_draft_queue('configure',a,null,null,null,'{"enabled":false}');
 perform pg_temp.check(not exists(select 1 from public.local_draft_jobs where owner_id=a),'opt out clears temporary drafts');
 perform pg_temp.check(public.local_draft_queue('claim',null,h,d)->>'error'='disabled','opt out blocks worker');
 perform public.local_draft_queue('configure',a,null,null,null,'{"enabled":true}');
 perform public.local_photo_queue('register',a,repeat('37',32),d);
 perform pg_temp.check(public.local_draft_queue('claim',null,repeat('37',32),d)->>'error'='disabled','rotated OCR device requires new consent');
 perform pg_temp.check(not has_table_privilege('authenticated','public.local_draft_jobs','select'),'no direct authenticated table access');
 perform pg_temp.check(not has_function_privilege('anon','public.local_draft_queue(text,uuid,text,uuid,uuid,jsonb)','execute'),'service only RPC');
end;$$;
select 'PASS full local trial: explicit opt-in, owner boundaries, lease/TTL/idempotence, one draft, consent reset after device replacement, private service-only tables' as result;
