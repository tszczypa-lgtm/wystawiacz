-- Run ONLY in an isolated empty test database; storage is a minimal fixture schema.
create role anon;
create role authenticated;
create role service_role bypassrls;
create table public.customer_accounts(owner_id uuid primary key,suspended boolean not null default false);
create schema storage;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(bucket_id text);
alter table storage.objects enable row level security;
grant usage on schema storage to authenticated;
grant select on storage.objects to authenticated;
create policy broad_fixture on storage.objects for select to authenticated using(true);
insert into storage.objects values('mobile-capture-audio'),('other-bucket');
\ir ../supabase/030_mobile_capture.sql
\ir ../supabase/030_mobile_capture.sql
insert into public.customer_accounts(owner_id) values('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002');
do $$
declare owner uuid:='00000000-0000-0000-0000-000000000001'; other uuid:='00000000-0000-0000-0000-000000000002'; id uuid:='00000000-0000-0000-0000-000000000011'; payload jsonb; result jsonb;
begin
 payload:=jsonb_build_object('format','wystawiacz-mobile-capture-v1','id',id,'name','Test','parts',jsonb_build_array(jsonb_build_object('id','00000000-0000-0000-0000-000000000022','comment','ABC','photos','[]'::jsonb)));
 result:=public.save_mobile_capture_session(owner,id,0,payload);
 if result->>'revision'<>'1' then raise exception 'Wrong initial revision';end if;
 if not (public.save_mobile_capture_session(owner,id,0,payload)->>'conflict')::boolean then raise exception 'Missing conflict';end if;
 if public.save_mobile_capture_session(other,id,0,payload)->>'revision'<>'1' then raise exception 'Tenant collision';end if;
 if public.save_mobile_capture_session(owner,id,1,payload)->>'revision'<>'2' then raise exception 'Missing atomic increment';end if;
 if (select count(*) from public.mobile_capture_sessions)<>2 then raise exception 'Wrong tenant row count';end if;
 if has_table_privilege('authenticated','public.mobile_capture_sessions','select') or has_table_privilege('anon','public.mobile_capture_sessions','insert') then raise exception 'Client table access';end if;
 if has_function_privilege('authenticated','public.save_mobile_capture_session(uuid,uuid,integer,jsonb)','execute') then raise exception 'Client RPC access';end if;
 if not has_function_privilege('service_role','public.save_mobile_capture_session(uuid,uuid,integer,jsonb)','execute') then raise exception 'Missing server RPC access';end if;
 if (select public from storage.buckets where storage.buckets.id='mobile-capture-audio') then raise exception 'Public audio bucket';end if;
 update public.customer_accounts set suspended=true where owner_id=owner;
 begin perform public.save_mobile_capture_session(owner,id,2,payload);raise exception 'Suspended write allowed';exception when raise_exception then if sqlerrm<>'Forbidden' then raise;end if;end;
end $$;
set role authenticated;
do $$begin if (select count(*) from storage.objects)<>1 then raise exception 'Private bucket exposed by broad policy';end if;end $$;
reset role;
