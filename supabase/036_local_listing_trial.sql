begin;
create table if not exists public.local_draft_settings(
 owner_id uuid primary key references auth.users(id) on delete cascade,
 enabled boolean not null default false,
 device_id uuid references public.local_photo_devices(id) on delete set null,
 last_seen timestamptz, model text
);
create table if not exists public.local_draft_jobs(
 id uuid primary key,owner_id uuid not null references auth.users(id) on delete cascade,
 device_id uuid not null references public.local_photo_devices(id) on delete cascade,
 state text not null default 'queued' check(state in ('queued','leased','done','failed')),
 payload jsonb, payload_hash text not null, result jsonb,lease uuid,lease_until timestamptz,
 created_at timestamptz not null default now(),expires_at timestamptz not null default now()+interval '20 minutes',
 check(octet_length(payload::text)<=65536),check(octet_length(result::text)<=65536)
);
create index if not exists local_draft_jobs_queue on public.local_draft_jobs(device_id,created_at);
alter table public.local_draft_settings enable row level security;
alter table public.local_draft_jobs enable row level security;
revoke all on public.local_draft_settings,public.local_draft_jobs from public,anon,authenticated;
grant all on public.local_draft_settings,public.local_draft_jobs to service_role;
create or replace function public.local_draft_queue(
 p_action text,p_owner uuid default null,p_hash text default null,p_device uuid default null,
 p_job uuid default null,p_payload jsonb default '{}'
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare d public.local_photo_devices;s public.local_draft_settings;j public.local_draft_jobs;v_owner uuid;
begin
 if p_action='cleanup' then delete from public.local_draft_jobs where expires_at<=now();return '{}'::jsonb;end if;
 if p_action in ('claim','inspect','finish') then
  select * into d from public.local_photo_devices where id=p_device and token_hash=p_hash and expires_at>now() for update;
  if not found or not exists(select 1 from public.customer_accounts where owner_id=d.owner_id and not suspended) then return jsonb_build_object('error','unauthorized');end if;
  v_owner:=d.owner_id;
 else
  v_owner:=p_owner;
  if v_owner is null then return jsonb_build_object('error','unauthorized');end if;
  perform pg_advisory_xact_lock(hashtextextended(v_owner::text,36));
  select * into d from public.local_photo_devices where owner_id=v_owner and expires_at>now() for update;
 end if;
 select * into s from public.local_draft_settings where owner_id=v_owner for update;
 delete from public.local_draft_jobs where owner_id=v_owner and expires_at<=now();
 if p_action='status' then
  return jsonb_build_object('enabled',coalesce(s.enabled and s.device_id=d.id,false),'online',coalesce(s.enabled and s.device_id=d.id and (s.last_seen>now()-interval '90 seconds' or exists(select 1 from public.local_draft_jobs where device_id=d.id and state='leased' and lease_until>now())),false),'model',s.model,'lastSeen',s.last_seen);
 elsif p_action='configure' then
  if d.id is null then return jsonb_build_object('error','offline');end if;
  if p_payload->>'enabled' is null or p_payload->>'enabled' not in ('true','false') then return jsonb_build_object('error','action');end if;
  insert into public.local_draft_settings(owner_id,enabled,device_id) values(v_owner,(p_payload->>'enabled')::boolean,d.id)
   on conflict(owner_id) do update set enabled=excluded.enabled,device_id=excluded.device_id,last_seen=null,model=null;
  delete from public.local_draft_jobs where owner_id=v_owner;
  return jsonb_build_object('enabled',(p_payload->>'enabled')::boolean);
 end if;
 if s.enabled is not true or s.device_id is distinct from d.id or d.id is null then return jsonb_build_object('error','disabled');end if;
 if p_action='enqueue' then
  if s.last_seen is null or s.last_seen<now()-interval '90 seconds' then return jsonb_build_object('error','offline');end if;
  select * into j from public.local_draft_jobs where id=p_job;
  if found then
   if j.owner_id<>v_owner or j.device_id<>d.id or j.payload_hash is distinct from p_payload->>'hash' then return jsonb_build_object('error','conflict');end if;
   return jsonb_build_object('id',j.id,'state',j.state);
  end if;
  if exists(select 1 from public.local_draft_jobs where owner_id=v_owner and state in ('queued','leased')) or
    (select count(*) from public.local_draft_jobs where owner_id=v_owner and created_at>now()-interval '1 minute')>=6 then return jsonb_build_object('error','busy');end if;
  insert into public.local_draft_jobs(id,owner_id,device_id,payload,payload_hash) values(p_job,v_owner,d.id,p_payload->'input',p_payload->>'hash');
  return jsonb_build_object('id',p_job,'state','queued');
 elsif p_action='read' then
  select * into j from public.local_draft_jobs where id=p_job and owner_id=v_owner and device_id=d.id;
  if not found then return jsonb_build_object('error','missing');end if;
  return jsonb_build_object('id',j.id,'state',j.state,'result',j.result);
 elsif p_action='cancel' then
  delete from public.local_draft_jobs where id=p_job and owner_id=v_owner and device_id=d.id;return jsonb_build_object('cancelled',true);
 elsif p_action='claim' then
  update public.local_draft_settings set last_seen=now(),model=left(p_payload->>'model',160) where owner_id=v_owner;
  if exists(select 1 from public.local_draft_jobs where device_id=d.id and state='leased' and lease_until>now()) then return jsonb_build_object('job',null);end if;
  select * into j from public.local_draft_jobs where device_id=d.id and (state='queued' or (state='leased' and lease_until<=now())) order by created_at,id for update skip locked limit 1;
  if not found then return jsonb_build_object('job',null);end if;
  update public.local_draft_jobs set state='leased',lease=gen_random_uuid(),lease_until=now()+interval '8 minutes' where id=j.id returning * into j;
  return jsonb_build_object('job',jsonb_build_object('id',j.id,'lease',j.lease,'payload',j.payload));
 elsif p_action in ('inspect','finish') then
  select * into j from public.local_draft_jobs where id=p_job and device_id=d.id for update;
  if not found or j.lease is distinct from (p_payload->>'lease')::uuid then return jsonb_build_object('error','conflict');end if;
  if j.state in ('done','failed') then return jsonb_build_object('saved',true);end if;
  if j.state<>'leased' or j.lease_until<=now() then return jsonb_build_object('error','conflict');end if;
  if p_action='inspect' then return jsonb_build_object('payload',j.payload);end if;
  update public.local_draft_jobs set state=case when p_payload->>'failed'='true' then 'failed' else 'done' end,payload=null,result=p_payload->'result' where id=j.id;
  return jsonb_build_object('saved',true);
 end if;
 return jsonb_build_object('error','action');
end;$$;
revoke all on function public.local_draft_queue(text,uuid,text,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.local_draft_queue(text,uuid,text,uuid,uuid,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
