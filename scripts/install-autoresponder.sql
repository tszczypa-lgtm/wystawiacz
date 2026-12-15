-- First installation only. Creates the autoresponder module; does not change sessions/offers.
-- All three migrations are atomic. Existing module tables stop installation.
begin;
do $$ begin
 if to_regclass('public.allegro_autoresponder_settings') is not null
 or to_regclass('public.allegro_autoresponder_jobs') is not null then
  raise exception 'Autoresponder tables already exist. Stop and check migrations instead of reinstalling.';
 end if;
end $$;

-- Source: 031_allegro_autoresponder.sql
-- Separate opt-in module. No listing/session tables or existing credentials are changed.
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


-- Source: 032_autoresponder_channels.sql
-- Apply after 031, with the autoresponder global flag off during rollout.
-- Preserve every existing setting/job. No session, listing or order data changes.
alter table public.allegro_autoresponder_settings
 add column if not exists include_discussions boolean not null default false,
 add column if not exists issue_offset integer not null default 0 check(issue_offset>=0),
 add column if not exists problem_page text check(length(problem_page)<=2000),
 add column if not exists scan_channel integer not null default 0 check(scan_channel between 0 and 2);
alter table public.allegro_autoresponder_jobs
 add column if not exists channel text not null default 'message' check(channel in ('message','problem','discussion'));
alter table public.allegro_autoresponder_jobs drop constraint if exists allegro_autoresponder_jobs_seller_id_thread_id_key;
create unique index if not exists allegro_autoresponder_source on public.allegro_autoresponder_jobs(seller_id,thread_id,source_message_id);
create unique index if not exists allegro_autoresponder_unsettled on public.allegro_autoresponder_jobs(seller_id,thread_id) where state in ('pending','sending','uncertain');

create or replace function public.autoresponder_configure_channels(p_owner uuid,p_seller text,p_enabled boolean,p_template text,p_delay integer,p_discussions boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
 perform public.autoresponder_configure(p_owner,p_seller,p_enabled,p_template,p_delay);
 update public.allegro_autoresponder_settings set include_discussions=p_discussions,issue_offset=0,problem_page=null,scan_channel=0 where owner_id=p_owner;
end;$$;

create or replace function public.autoresponder_enqueue(p_owner uuid,p_epoch uuid,p_lease uuid,p_channel text,p_thread text,p_source text,p_due timestamptz,p_body text) returns void
language plpgsql security definer set search_path='' as $$
declare s public.allegro_autoresponder_settings;
begin
 select * into s from public.allegro_autoresponder_settings where owner_id=p_owner and enabled and epoch=p_epoch and lease=p_lease and lease_until>now() for update;
 if not found then return;end if;
 if p_channel not in ('message','problem','discussion') or p_channel is null then raise exception 'Invalid channel';end if;
 if p_channel<>'message' and not s.include_discussions then return;end if;
 if (p_channel='message' and p_thread !~ '^[A-Za-z0-9_-]{1,200}$') or
    (p_channel='problem' and p_thread !~ '^problem:[A-Za-z0-9_-]{1,180}$') or
    (p_channel='discussion' and p_thread !~ '^issue:[0-9a-fA-F-]{36}$') or
    p_source !~ '^[A-Za-z0-9_-]{1,200}$' then raise exception 'Invalid identifier';end if;
 -- An uncertain/in-flight reply blocks this conversation, not other conversations.
 if exists(select 1 from public.allegro_autoresponder_jobs where seller_id=s.seller_id and thread_id=p_thread and state in ('pending','sending','uncertain')) then return;end if;
 -- Bound bot-to-bot loops even if the other service never labels its messages.
 if (select count(*) from public.allegro_autoresponder_jobs where seller_id=s.seller_id and thread_id=p_thread and state in ('sending','sent','uncertain') and updated_at>now()-interval '24 hours')>=5 then return;end if;
 insert into public.allegro_autoresponder_jobs(owner_id,seller_id,epoch,channel,thread_id,source_message_id,due_at,body)
 values(p_owner,s.seller_id,p_epoch,p_channel,p_thread,p_source,p_due,p_body) on conflict do nothing;
end;$$;

create or replace function public.autoresponder_claim_job(p_owner uuid,p_epoch uuid,p_lease uuid,p_job uuid) returns setof public.allegro_autoresponder_jobs
language plpgsql security definer set search_path='' as $$
declare s public.allegro_autoresponder_settings;
begin
 select * into s from public.allegro_autoresponder_settings where owner_id=p_owner and enabled and epoch=p_epoch and lease=p_lease and lease_until>now() for update;
 if not found then return;end if;
 return query update public.allegro_autoresponder_jobs set state='sending',updated_at=now()
 where id=p_job and owner_id=p_owner and epoch=p_epoch and seller_id=s.seller_id and state='pending' and due_at<=now()
 and (channel='message' or s.include_discussions) returning *;
end;$$;
revoke all on function public.autoresponder_configure_channels(uuid,text,boolean,text,integer,boolean),public.autoresponder_enqueue(uuid,uuid,uuid,text,text,text,timestamptz,text),public.autoresponder_claim_job(uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.autoresponder_configure_channels(uuid,text,boolean,text,integer,boolean),public.autoresponder_enqueue(uuid,uuid,uuid,text,text,text,timestamptz,text),public.autoresponder_claim_job(uuid,uuid,uuid,uuid) to service_role;


-- Source: 033_autoresponder_rules.sql
-- Pause the scheduled module during rollout. Requires 031 and 032.
-- Only module-owned settings/jobs change; existing templates/history are retained.
alter table public.allegro_autoresponder_settings
 add column if not exists rules jsonb check(rules is null or jsonb_typeof(rules)='object'),
 add column if not exists claim_offset integer not null default 0 check(claim_offset>=0);
alter table public.allegro_autoresponder_settings drop constraint if exists allegro_autoresponder_settings_scan_channel_check;
alter table public.allegro_autoresponder_settings add constraint allegro_autoresponder_settings_scan_channel_check check(scan_channel between 0 and 3);
alter table public.allegro_autoresponder_jobs drop constraint if exists allegro_autoresponder_jobs_channel_check;
alter table public.allegro_autoresponder_jobs add constraint allegro_autoresponder_jobs_channel_check check(channel in ('message','problem','discussion','claim'));
alter table public.allegro_autoresponder_jobs
 add column if not exists content_hash text check(content_hash is null or content_hash ~ '^[0-9a-f]{64}$'),
 add column if not exists received_at timestamptz,
 add column if not exists source_kind text not null default 'buyer' check(source_kind in ('buyer','admin')),
 add column if not exists reply_number integer not null default 1 check(reply_number>=1);

create or replace function public.autoresponder_legacy_rules(p_template text,p_delay integer,p_discussions boolean) returns jsonb
language sql immutable set search_path='' as $$
 select jsonb_object_agg(c,jsonb_build_object('enabled',c='message' or (c<>'claim' and p_discussions),
 'firstText',p_template,'nextText',p_template,'firstDelay',p_delay,'nextDelay',p_delay,'maxAge',480,'maxReplies',5,
 'skipSeller',true,'ignoreDuplicates',false,'replyAdmin',false,'schedule',jsonb_build_object('mode','always','week',
 (select jsonb_agg(jsonb_build_object('enabled',d<5,'from','08:00','to','16:00') order by d) from generate_series(0,6) d))))
 from unnest(array['message','discussion','problem','claim']) c;
$$;
update public.allegro_autoresponder_settings set rules=public.autoresponder_legacy_rules(template,delay_minutes,include_discussions) where rules is null;

create or replace function public.autoresponder_configure_rules(p_owner uuid,p_seller text,p_enabled boolean,p_rules jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare c text;r jsonb;d jsonb;k text;n integer;any_enabled boolean=false;
begin
 if jsonb_typeof(p_rules) is distinct from 'object' then raise exception 'Invalid rules';end if;
 if (select count(*) from jsonb_object_keys(p_rules))<>4 then raise exception 'Invalid channels';end if;
 foreach c in array array['message','discussion','problem','claim'] loop
  r=p_rules->c;
  if jsonb_typeof(r) is distinct from 'object' then raise exception 'Invalid rule';end if;
  foreach k in array array['enabled','skipSeller','ignoreDuplicates','replyAdmin'] loop
   if jsonb_typeof(r->k) is distinct from 'boolean' then raise exception 'Invalid boolean';end if;
  end loop;
  if jsonb_typeof(r->'firstText') is distinct from 'string' or length(trim(r->>'firstText')) not between 1 and 1800 or jsonb_typeof(r->'nextText') is distinct from 'string' or length(r->>'nextText')>1800 then raise exception 'Invalid template';end if;
  foreach k in array array['firstDelay','nextDelay','maxAge','maxReplies'] loop
   if jsonb_typeof(r->k) is distinct from 'number' or (r->>k) !~ '^[0-9]{1,3}$' then raise exception 'Invalid number';end if;
   n=(r->>k)::integer;
   if n<1 or n>(case when k='maxReplies' then 20 else 480 end) then raise exception 'Invalid range';end if;
  end loop;
  if (r->>'maxAge')::integer<greatest((r->>'firstDelay')::integer,(r->>'nextDelay')::integer) then raise exception 'Invalid age';end if;
  if c in ('message','problem') and (r->>'replyAdmin')::boolean then raise exception 'Invalid admin rule';end if;
  if r#>>'{schedule,mode}' not in ('always','outside','selected') or r#>>'{schedule,mode}' is null or jsonb_typeof(r#>'{schedule,week}') is distinct from 'array' then raise exception 'Invalid schedule';end if;
  if jsonb_array_length(r#>'{schedule,week}')<>7 then raise exception 'Invalid week';end if;
  for d in select * from jsonb_array_elements(r#>'{schedule,week}') loop
   if jsonb_typeof(d->'enabled') is distinct from 'boolean' or d->>'from' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or d->>'to' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or d->>'from' is null or d->>'to' is null or d->>'from'=d->>'to' then raise exception 'Invalid hours';end if;
  end loop;
  if r#>>'{schedule,mode}'='selected' and not exists(select 1 from jsonb_array_elements(r#>'{schedule,week}') x where (x->>'enabled')::boolean) then raise exception 'Empty schedule';end if;
  any_enabled=any_enabled or (r->>'enabled')::boolean;
 end loop;
 if p_enabled is distinct from any_enabled then raise exception 'Invalid enabled state';end if;
 perform public.autoresponder_configure(p_owner,p_seller,p_enabled,p_rules#>>'{message,firstText}',least((p_rules#>>'{message,firstDelay}')::integer,60));
 update public.allegro_autoresponder_settings set rules=p_rules,include_discussions=(p_rules#>>'{discussion,enabled}')::boolean or (p_rules#>>'{problem,enabled}')::boolean or (p_rules#>>'{claim,enabled}')::boolean,issue_offset=0,claim_offset=0,problem_page=null,scan_channel=0 where owner_id=p_owner;
end;$$;

create or replace function public.autoresponder_rule_context(p_owner uuid,p_epoch uuid,p_lease uuid,p_thread text,p_hash text)
returns table(attempts bigint,recent_count bigint,duplicate boolean)
language sql security definer set search_path='' as $$
 select count(j.id) filter(where j.state in ('sending','sent','uncertain')),
 count(j.id) filter(where j.state in ('sending','sent','uncertain') and j.updated_at>now()-interval '24 hours'),
 coalesce(bool_or(j.content_hash=p_hash and j.state in ('sending','sent','uncertain')),false)
 from public.allegro_autoresponder_settings s left join public.allegro_autoresponder_jobs j on j.owner_id=s.owner_id and j.seller_id=s.seller_id and j.thread_id=p_thread
 where s.owner_id=p_owner and s.enabled and s.epoch=p_epoch and s.lease=p_lease and s.lease_until>now() group by s.owner_id;
$$;

create or replace function public.autoresponder_enqueue_rule(p_owner uuid,p_epoch uuid,p_lease uuid,p_channel text,p_thread text,p_source text,p_received timestamptz,p_hash text,p_kind text,p_body text) returns void
language plpgsql security definer set search_path='' as $$
declare s public.allegro_autoresponder_settings;r jsonb;stats record;expected text;delay integer;
begin
 select * into s from public.allegro_autoresponder_settings where owner_id=p_owner and enabled and epoch=p_epoch and lease=p_lease and lease_until>now() for update;
 if not found then return;end if;
 if p_channel is null or p_channel not in ('message','problem','discussion','claim') then raise exception 'Invalid channel';end if;
 r=coalesce(s.rules,public.autoresponder_legacy_rules(s.template,s.delay_minutes,s.include_discussions))->p_channel;
 if (r->>'enabled')::boolean is distinct from true then return;end if;
 if p_thread is null or p_source is null or p_source !~ '^[A-Za-z0-9_-]{1,200}$' or
 (p_channel='message' and p_thread !~ '^[A-Za-z0-9_-]{1,200}$') or
 (p_channel='problem' and p_thread !~ '^problem:[A-Za-z0-9_-]{1,180}$') or
 (p_channel='discussion' and p_thread !~ '^issue:[0-9a-fA-F-]{36}$') or
 (p_channel='claim' and p_thread !~ '^claim:[0-9a-fA-F-]{36}$') then raise exception 'Invalid identifier';end if;
 if p_kind is null or p_kind not in ('buyer','admin') or (p_kind='admin' and (p_channel not in ('discussion','claim') or not (r->>'replyAdmin')::boolean)) then raise exception 'Invalid actor';end if;
 if p_received is null or p_received<s.armed_at or p_received>now() or p_received<now()-make_interval(mins=>(r->>'maxAge')::integer) then return;end if;
 if exists(select 1 from public.allegro_autoresponder_jobs where seller_id=s.seller_id and thread_id=p_thread and state in ('pending','sending','uncertain')) then return;end if;
 select * into stats from public.autoresponder_rule_context(p_owner,p_epoch,p_lease,p_thread,p_hash);
 if stats.recent_count>=(r->>'maxReplies')::integer or ((r->>'ignoreDuplicates')::boolean and stats.duplicate) then return;end if;
 expected=E'Automatyczne potwierdzenie odbioru.\n'||case when stats.attempts=0 then r->>'firstText' else coalesce(nullif(r->>'nextText',''),r->>'firstText') end;
 if p_body is distinct from expected then raise exception 'Rule changed';end if;
 delay=case when stats.attempts=0 then (r->>'firstDelay')::integer else (r->>'nextDelay')::integer end;
 insert into public.allegro_autoresponder_jobs(owner_id,seller_id,epoch,channel,thread_id,source_message_id,due_at,body,content_hash,source_kind,received_at,reply_number)
 values(p_owner,s.seller_id,p_epoch,p_channel,p_thread,p_source,p_received+make_interval(mins=>delay),p_body,p_hash,p_kind,p_received,stats.attempts+1) on conflict do nothing;
end;$$;

create or replace function public.autoresponder_claim_job(p_owner uuid,p_epoch uuid,p_lease uuid,p_job uuid) returns setof public.allegro_autoresponder_jobs
language plpgsql security definer set search_path='' as $$
declare s public.allegro_autoresponder_settings;j public.allegro_autoresponder_jobs;r jsonb;stats record;
begin
 select * into s from public.allegro_autoresponder_settings where owner_id=p_owner and enabled and epoch=p_epoch and lease=p_lease and lease_until>now() for update;
 if not found then return;end if;
 select * into j from public.allegro_autoresponder_jobs where id=p_job and owner_id=p_owner and epoch=p_epoch and seller_id=s.seller_id and state='pending' and due_at<=now();
 if not found then return;end if;
 r=coalesce(s.rules,public.autoresponder_legacy_rules(s.template,s.delay_minutes,s.include_discussions))->j.channel;
 if (r->>'enabled')::boolean is distinct from true then return;end if;
 select * into stats from public.autoresponder_rule_context(p_owner,p_epoch,p_lease,j.thread_id,j.content_hash);
 if stats.recent_count>=(r->>'maxReplies')::integer or ((r->>'ignoreDuplicates')::boolean and stats.duplicate) then return;end if;
 return query update public.allegro_autoresponder_jobs set state='sending',updated_at=now() where id=p_job and state='pending' returning *;
end;$$;
revoke all on function public.autoresponder_legacy_rules(text,integer,boolean),public.autoresponder_configure_rules(uuid,text,boolean,jsonb),public.autoresponder_rule_context(uuid,uuid,uuid,text,text),public.autoresponder_enqueue_rule(uuid,uuid,uuid,text,text,text,timestamptz,text,text,text),public.autoresponder_claim_job(uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.autoresponder_legacy_rules(text,integer,boolean),public.autoresponder_configure_rules(uuid,text,boolean,jsonb),public.autoresponder_rule_context(uuid,uuid,uuid,text,text),public.autoresponder_enqueue_rule(uuid,uuid,uuid,text,text,text,timestamptz,text,text,text),public.autoresponder_claim_job(uuid,uuid,uuid,uuid) to service_role;


notify pgrst, 'reload schema';
commit;

