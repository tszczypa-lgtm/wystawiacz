begin;

create table if not exists public.local_photo_devices (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  id uuid not null unique,
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz not null,
  last_seen timestamptz,
  model text
);
create table if not exists public.local_photo_jobs (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  device_id uuid not null references public.local_photo_devices(id) on delete cascade,
  state text not null default 'queued' check (state in ('queued','leased','done','failed')),
  image text,
  image_hash text not null,
  result jsonb,
  lease uuid,
  lease_until timestamptz,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '20 minutes',
  check (octet_length(image) <= 4194304),
  check (octet_length(result::text) <= 32768)
);
create index if not exists local_photo_jobs_queue on public.local_photo_jobs(device_id,created_at);
alter table public.local_photo_devices enable row level security;
alter table public.local_photo_jobs enable row level security;
revoke all on public.local_photo_devices, public.local_photo_jobs from public, anon, authenticated;
grant all on public.local_photo_devices, public.local_photo_jobs to service_role;

-- Service-only capability boundary: browser identity and worker credentials are
-- checked by the API; workers cannot name an owner or access any other tables.
create or replace function public.local_photo_queue(
  p_action text, p_owner uuid default null, p_hash text default null,
  p_device uuid default null, p_job uuid default null, p_payload jsonb default '{}'
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare d public.local_photo_devices; j public.local_photo_jobs; v_owner uuid;
begin
  if p_action = 'cleanup' then
    delete from public.local_photo_devices where expires_at <= now();
    delete from public.local_photo_jobs where expires_at <= now();
    return '{}'::jsonb;
  end if;
  if p_action in ('claim','finish') then
    select * into d from public.local_photo_devices where id=p_device and token_hash=p_hash and expires_at>now() for update;
    if not found or not exists(select 1 from public.customer_accounts where owner_id=d.owner_id and not suspended) then
      return jsonb_build_object('error','unauthorized');
    end if;
    v_owner := d.owner_id;
  else
    v_owner := p_owner;
    if v_owner is null then return jsonb_build_object('error','unauthorized'); end if;
    perform pg_advisory_xact_lock(hashtextextended(v_owner::text, 34));
    select * into d from public.local_photo_devices where owner_id=v_owner for update;
  end if;
  delete from public.local_photo_jobs where owner_id=v_owner and expires_at<=now();
  if p_action = 'register' then
    delete from public.local_photo_devices where owner_id=v_owner;
    insert into public.local_photo_devices(owner_id,id,token_hash,expires_at)
      values(v_owner,p_device,p_hash,now()+interval '30 days') returning * into d;
    return jsonb_build_object('id',d.id,'expiresAt',d.expires_at);
  elsif p_action = 'revoke' then
    delete from public.local_photo_devices where owner_id=v_owner;
    return jsonb_build_object('revoked',true);
  elsif p_action = 'status' then
    return jsonb_build_object('device',case when d.id is null then null else jsonb_build_object(
      'id',d.id,'expiresAt',d.expires_at,'lastSeen',d.last_seen,'model',d.model,
      'online',d.expires_at>now() and (coalesce(d.last_seen>now()-interval '90 seconds',false) or exists(
        select 1 from public.local_photo_jobs where device_id=d.id and state='leased' and lease_until>now()))) end);
  elsif p_action = 'enqueue' then
    if d.id is null or d.expires_at<=now() or ((d.last_seen is null or d.last_seen<now()-interval '90 seconds') and not exists(
      select 1 from public.local_photo_jobs where device_id=d.id and state='leased' and lease_until>now())) then
      return jsonb_build_object('error','offline');
    end if;
    select * into j from public.local_photo_jobs where id=p_job;
    if found then
      if j.owner_id<>v_owner or j.device_id<>d.id or j.image_hash is distinct from p_payload->>'imageHash' then return jsonb_build_object('error','conflict'); end if;
      return jsonb_build_object('id',j.id,'state',j.state);
    end if;
    if (select count(*) from public.local_photo_jobs where owner_id=v_owner and state in ('queued','leased'))>=5 or
       (select count(*) from public.local_photo_jobs where owner_id=v_owner and created_at>now()-interval '1 minute')>=30 then
      return jsonb_build_object('error','busy');
    end if;
    insert into public.local_photo_jobs(id,owner_id,device_id,image,image_hash) values(p_job,v_owner,d.id,p_payload->>'image',p_payload->>'imageHash');
    return jsonb_build_object('id',p_job,'state','queued');
  elsif p_action = 'read' then
    select * into j from public.local_photo_jobs where id=p_job and owner_id=v_owner;
    if not found then return jsonb_build_object('error','missing'); end if;
    return jsonb_build_object('id',j.id,'state',j.state,'result',j.result);
  elsif p_action = 'cancel' then
    delete from public.local_photo_jobs where id=p_job and owner_id=v_owner;
    return jsonb_build_object('cancelled',true);
  elsif p_action = 'claim' then
    update public.local_photo_devices set last_seen=now(),model=left(p_payload->>'model',160) where id=d.id;
    if exists(select 1 from public.local_photo_jobs where device_id=d.id and state='leased' and lease_until>now()) then
      return jsonb_build_object('job',null);
    end if;
    select * into j from public.local_photo_jobs where device_id=d.id and
      (state='queued' or (state='leased' and lease_until<=now())) order by created_at for update skip locked limit 1;
    if not found then return jsonb_build_object('job',null); end if;
    update public.local_photo_jobs set state='leased',lease=gen_random_uuid(),lease_until=now()+interval '5 minutes'
      where id=j.id returning * into j;
    return jsonb_build_object('job',jsonb_build_object('id',j.id,'lease',j.lease,'image',j.image));
  elsif p_action = 'finish' then
    update public.local_photo_devices set last_seen=now() where id=d.id;
    select * into j from public.local_photo_jobs where id=p_job and device_id=d.id for update;
    if not found or j.lease is distinct from (p_payload->>'lease')::uuid then return jsonb_build_object('error','conflict'); end if;
    if j.state in ('done','failed') then return jsonb_build_object('saved',true); end if;
    if j.lease_until<=now() or j.state<>'leased' then return jsonb_build_object('error','conflict'); end if;
    update public.local_photo_jobs set state=case when p_payload->>'failed'='true' then 'failed' else 'done' end,
      image=null,result=p_payload->'result' where id=j.id;
    return jsonb_build_object('saved',true);
  end if;
  return jsonb_build_object('error','action');
end;
$$;
revoke all on function public.local_photo_queue(text,uuid,text,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.local_photo_queue(text,uuid,text,uuid,uuid,jsonb) to service_role;
notify pgrst, 'reload schema';
commit;
