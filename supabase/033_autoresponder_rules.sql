-- Pause the scheduled module during rollout. Requires 031 and 032.
-- Only module-owned settings/jobs change; existing templates/history are retained.
begin;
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
commit;
