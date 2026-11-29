-- Mobile preparation is isolated from published offers and stable workspace sessions.
begin;
create table if not exists public.mobile_capture_sessions (
 owner_id uuid not null references public.customer_accounts(owner_id) on delete cascade,
 id uuid not null, name text not null check(length(name) between 1 and 120),
 payload jsonb not null check(payload->>'format'='wystawiacz-mobile-capture-v1' and jsonb_typeof(payload->'parts')='array' and jsonb_array_length(payload->'parts') between 1 and 200),
 revision integer not null default 1, updated_at timestamptz not null default now(),
 primary key(owner_id,id)
);
alter table public.mobile_capture_sessions enable row level security;
revoke all on public.mobile_capture_sessions from public,anon,authenticated;
grant all on public.mobile_capture_sessions to service_role;
create or replace function public.save_mobile_capture_session(p_owner uuid,p_id uuid,p_revision integer,p_payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare current_row public.mobile_capture_sessions;
begin
 perform 1 from public.customer_accounts where owner_id=p_owner and not suspended for update;
 if not found then raise exception 'Forbidden'; end if;
 if p_revision<0 or p_payload->>'id'<>p_id::text or octet_length(p_payload::text)>1048576 then raise exception 'Invalid payload'; end if;
 select * into current_row from public.mobile_capture_sessions where owner_id=p_owner and id=p_id for update;
 if found and current_row.revision<>p_revision then return jsonb_build_object('conflict',true); end if;
 if not found and p_revision<>0 then return jsonb_build_object('conflict',true); end if;
 if current_row.id is null then
  if (select count(*) from public.mobile_capture_sessions where owner_id=p_owner)>=100 then raise exception 'Session limit'; end if;
  insert into public.mobile_capture_sessions(owner_id,id,name,payload) values(p_owner,p_id,p_payload->>'name',p_payload) returning * into current_row;
 else
  update public.mobile_capture_sessions set payload=p_payload,name=p_payload->>'name',revision=revision+1,updated_at=now() where owner_id=p_owner and id=p_id returning * into current_row;
 end if;
 return jsonb_build_object('revision',current_row.revision);
end; $$;
revoke all on function public.save_mobile_capture_session(uuid,uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function public.save_mobile_capture_session(uuid,uuid,integer,jsonb) to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('mobile-capture-audio','mobile-capture-audio',false,8388608,array['audio/webm','audio/mp4','audio/ogg','audio/wav'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
-- Only the owner-checked server API can read/write this bucket.
-- Restrictive scope also protects this bucket if an older broad permissive policy exists.
drop policy if exists mobile_capture_server_only on storage.objects;
create policy mobile_capture_server_only on storage.objects as restrictive for all to anon,authenticated
using(bucket_id<>'mobile-capture-audio') with check(bucket_id<>'mobile-capture-audio');
commit;
