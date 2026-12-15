-- Read-only schema check. Run in Supabase SQL Editor; no customer data is read.
with required_columns(migration, table_name, column_name) as (
 values
 ('031', 'allegro_autoresponder_settings', 'owner_id'),
 ('031', 'allegro_autoresponder_jobs', 'owner_id'),
 ('032', 'allegro_autoresponder_settings', 'include_discussions'),
 ('032', 'allegro_autoresponder_settings', 'issue_offset'),
 ('032', 'allegro_autoresponder_settings', 'problem_page'),
 ('032', 'allegro_autoresponder_settings', 'scan_channel'),
 ('032', 'allegro_autoresponder_jobs', 'channel'),
 ('033', 'allegro_autoresponder_settings', 'rules'),
 ('033', 'allegro_autoresponder_settings', 'claim_offset'),
 ('033', 'allegro_autoresponder_jobs', 'content_hash'),
 ('033', 'allegro_autoresponder_jobs', 'received_at'),
 ('033', 'allegro_autoresponder_jobs', 'source_kind'),
 ('033', 'allegro_autoresponder_jobs', 'reply_number')
), required_functions(migration, signature) as (
 values
 ('031', 'public.autoresponder_configure(uuid,text,boolean,text,integer)'),
 ('031', 'public.autoresponder_claim_owner()'),
 ('031', 'public.autoresponder_claim_job(uuid,uuid,uuid,uuid)'),
 ('032', 'public.autoresponder_configure_channels(uuid,text,boolean,text,integer,boolean)'),
 ('033', 'public.autoresponder_configure_rules(uuid,text,boolean,jsonb)'),
 ('033', 'public.autoresponder_rule_context(uuid,uuid,uuid,text,text)'),
 ('033', 'public.autoresponder_enqueue_rule(uuid,uuid,uuid,text,text,text,timestamp with time zone,text,text,text)')
), checks as (
 select r.migration, r.table_name || '.' || r.column_name as element,
 exists(select 1 from information_schema.columns c where c.table_schema='public'
  and c.table_name=r.table_name and c.column_name=r.column_name) as present
 from required_columns r
 union all
 select migration, signature, to_regprocedure(signature) is not null
 from required_functions
)
select migration, element, case when present then 'OK' else 'BRAK' end as wynik
from checks order by migration, element;
