begin;

alter table public.local_photo_devices add column if not exists parallelism integer not null default 1 check (parallelism in (1,2));
alter table public.local_photo_jobs add column if not exists worker_slot text check (worker_slot in ('gpu-1','gpu-2'));

-- Separate RPC keeps the original single-worker protocol compatible.
create or replace function public.local_photo_lanes(
  p_action text, p_owner uuid default null, p_hash text default null,
  p_device uuid default null, p_payload jsonb default '{}'
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare d public.local_photo_devices; j public.local_photo_jobs; slot text;
begin
  if p_action = 'claim' then
    select * into d from public.local_photo_devices where id=p_device and token_hash=p_hash and expires_at>now() for update;
    if not found or not exists(select 1 from public.customer_accounts where owner_id=d.owner_id and not suspended) then
      return jsonb_build_object('error','unauthorized');
    end if;
    slot := p_payload->>'slot';
    if slot is null or slot not in ('gpu-1','gpu-2') then return jsonb_build_object('error','action'); end if;
    delete from public.local_photo_jobs where owner_id=d.owner_id and expires_at<=now();
    update public.local_photo_devices set last_seen=now(),model=left(p_payload->>'model',160) where id=d.id;
    if (slot='gpu-2' and d.parallelism<2) or
       exists(select 1 from public.local_photo_jobs where device_id=d.id and worker_slot=slot and state='leased' and lease_until>now()) or
       (select count(*) from public.local_photo_jobs where device_id=d.id and state='leased' and lease_until>now())>=d.parallelism then
      return jsonb_build_object('parallelism',d.parallelism,'job',null);
    end if;
    select * into j from public.local_photo_jobs where device_id=d.id and
      (state='queued' or (state='leased' and lease_until<=now())) order by created_at,id for update skip locked limit 1;
    if not found then return jsonb_build_object('parallelism',d.parallelism,'job',null); end if;
    update public.local_photo_jobs set state='leased',lease=gen_random_uuid(),lease_until=now()+interval '5 minutes',worker_slot=slot
      where id=j.id returning * into j;
    return jsonb_build_object('parallelism',d.parallelism,'job',jsonb_build_object('id',j.id,'lease',j.lease,'image',j.image));
  elsif p_action in ('status','configure') then
    if p_owner is null then return jsonb_build_object('error','unauthorized'); end if;
    perform pg_advisory_xact_lock(hashtextextended(p_owner::text,34));
    select * into d from public.local_photo_devices where owner_id=p_owner and expires_at>now() for update;
    if not found then return jsonb_build_object('parallelism',1); end if;
    if p_action='configure' then
      if p_payload->>'parallelism' is null or p_payload->>'parallelism' not in ('1','2') then return jsonb_build_object('error','action'); end if;
      if exists(select 1 from public.local_photo_jobs where device_id=d.id and expires_at>now() and state in ('queued','leased')) then
        return jsonb_build_object('error','busy');
      end if;
      update public.local_photo_devices set parallelism=(p_payload->>'parallelism')::integer where id=d.id returning * into d;
    end if;
    return jsonb_build_object('parallelism',d.parallelism);
  end if;
  return jsonb_build_object('error','action');
end;
$$;
revoke all on function public.local_photo_lanes(text,uuid,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.local_photo_lanes(text,uuid,text,uuid,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
