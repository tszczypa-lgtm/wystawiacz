-- Separate opt-in module. No listing/session tables or existing credentials are changed.
begin;
create table if not exists public.allegro_autoresponder_settings (
 owner_id uuid primary key references public.customer_accounts(owner_id) on delete cascade,
 seller_id text not null unique check(seller_id ~ '^[0-9]{1,30}$'),
 enabled boolean not null default false,
 template text not null check(length(trim(template)) between 1 and 2000),
 delay_minutes integer not null default 10 check(delay_minutes between 1 and 60),
 epoch uuid not null default gen_random_uuid(), armed_at timestamptz not null default now(),
 scan_offset integer not null default 0 check(scan_offset>=0),
 lease uuid, lease_until timestamptz, next_check_at timestamptz not null default now(),
 last_checked_at timestamptz, last_error text, updated_at timestamptz not null default now()
);
create table if not exists public.allegro_autoresponder_jobs (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references public.allegro_autoresponder_settings(owner_id) on delete cascade,
 seller_id text not null, epoch uuid not null,
 thread_id text not null check(length(thread_id) between 1 and 200),
 source_message_id text not null check(length(source_message_id) between 1 and 200),
 due_at timestamptz not null, body text not null check(length(trim(body)) between 1 and 2000),
 state text not null default 'pending' check(state in ('pending','sending','sent','uncertain','skipped')),
 sent_message_id text, reason text, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(seller_id,thread_id)
);
create index if not exists allegro_autoresponder_due on public.allegro_autoresponder_jobs(owner_id,due_at) where state='pending';
alter table public.allegro_autoresponder_settings enable row level security;
alter table public.allegro_autoresponder_jobs enable row level security;
revoke all on public.allegro_autoresponder_settings,public.allegro_autoresponder_jobs from anon,authenticated;
grant all on public.allegro_autoresponder_settings,public.allegro_autoresponder_jobs to service_role;

create or replace function public.autoresponder_configure(p_owner uuid,p_seller text,p_enabled boolean,p_template text,p_delay integer) returns void
language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.customer_accounts where owner_id=p_owner and (not suspended or not p_enabled) for update;
 if not found then raise exception 'Forbidden';end if;
 insert into public.allegro_autoresponder_settings(owner_id,seller_id,enabled,template,delay_minutes)
 values(p_owner,p_seller,p_enabled,p_template,p_delay)
 on conflict(owner_id) do update set seller_id=excluded.seller_id,enabled=excluded.enabled,template=excluded.template,
 delay_minutes=excluded.delay_minutes,epoch=gen_random_uuid(),armed_at=now(),scan_offset=0,next_check_at=now(),updated_at=now();
 update public.allegro_autoresponder_jobs set state='skipped',reason='settings_changed',updated_at=now() where owner_id=p_owner and state='pending';
end;$$;
create or replace function public.autoresponder_claim_owner() returns setof public.allegro_autoresponder_settings
language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
 select owner_id into target from public.allegro_autoresponder_settings where enabled and next_check_at<=now()
 and (lease_until is null or lease_until<now()) order by next_check_at,owner_id for update skip locked limit 1;
 if target is null then return;end if;
 return query update public.allegro_autoresponder_settings set lease=gen_random_uuid(),lease_until=now()+interval '2 minutes',next_check_at=now()+interval '1 minute'
 where owner_id=target returning *;
end;$$;
create or replace function public.autoresponder_claim_job(p_owner uuid,p_epoch uuid,p_lease uuid,p_job uuid) returns setof public.allegro_autoresponder_jobs
language plpgsql security definer set search_path='' as $$
declare seller text;
begin
 select seller_id into seller from public.allegro_autoresponder_settings where owner_id=p_owner and enabled and epoch=p_epoch and lease=p_lease and lease_until>now() for update;
 if seller is null then return;end if;
 return query update public.allegro_autoresponder_jobs set state='sending',updated_at=now()
 where id=p_job and owner_id=p_owner and epoch=p_epoch and seller_id=seller and state='pending' and due_at<=now() returning *;
end;$$;
revoke all on function public.autoresponder_configure(uuid,text,boolean,text,integer),public.autoresponder_claim_owner(),public.autoresponder_claim_job(uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.autoresponder_configure(uuid,text,boolean,text,integer),public.autoresponder_claim_owner(),public.autoresponder_claim_job(uuid,uuid,uuid,uuid) to service_role;
commit;
