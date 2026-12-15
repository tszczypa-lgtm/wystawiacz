-- Apply after 031, with the autoresponder global flag off during rollout.
-- Preserve every existing setting/job. No session, listing or order data changes.
begin;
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
commit;
