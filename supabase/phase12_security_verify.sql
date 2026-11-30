-- Read-only verification for 202612010003_phase12_security_review.sql.
-- Before applying: the final three counts must be zero; new-object results may
-- be empty and the existing function may still use the old expiry boundary.
-- After applying: constraints are validated, the trigger is enabled, only the
-- service role can execute the trigger function, and both expiry flags are true.

select
  con.conrelid::regclass as table_name,
  con.conname as constraint_name,
  con.contype as constraint_type,
  con.convalidated as is_validated,
  pg_catalog.pg_get_constraintdef(con.oid) as definition
from pg_catalog.pg_constraint as con
where con.connamespace = 'public'::regnamespace
  and (
    (con.conrelid = 'public.photographers'::regclass
      and con.conname = 'photographers_full_name_length_check')
    or
    (con.conrelid = 'public.photos'::regclass
      and con.conname in (
        'photos_original_path_identity_check',
        'photos_preview_path_identity_check'
      ))
    or
    (con.conrelid = 'public.bank_transactions'::regclass
      and con.conname = 'bank_transactions_request_event_pair_check')
  )
order by table_name, constraint_name;

select
  indexname,
  indexdef
from pg_catalog.pg_indexes
where schemaname = 'public'
  and indexname in (
    'payment_requests_guest_session_recent_idx',
    'payment_requests_guest_email_event_recent_idx',
    'purchase_items_request_photo_idx'
  )
order by indexname;

select
  tg.tgname as trigger_name,
  tg.tgenabled as enabled,
  pg_catalog.pg_get_triggerdef(tg.oid) as definition
from pg_catalog.pg_trigger as tg
join pg_catalog.pg_class as relation
  on relation.oid = tg.tgrelid
join pg_catalog.pg_namespace as namespace
  on namespace.oid = relation.relnamespace
where namespace.nspname = 'public'
  and relation.relname = 'payment_requests'
  and tg.tgname = 'payment_requests_enforce_rate_limits'
  and not tg.tgisinternal;

select
  proc.oid::regprocedure as function_signature,
  owner.rolname as function_owner,
  pg_catalog.has_function_privilege(
    'service_role',
    proc.oid,
    'EXECUTE'
  ) as service_role_can_execute,
  pg_catalog.has_function_privilege(
    'anon',
    proc.oid,
    'EXECUTE'
  ) as anon_can_execute,
  pg_catalog.has_function_privilege(
    'authenticated',
    proc.oid,
    'EXECUTE'
  ) as authenticated_can_execute,
  case
    when proc.proname = 'process_bank_email_notification' then
      pg_catalog.strpos(
        pg_catalog.pg_get_functiondef(proc.oid),
        'and p_transaction_at < request.expires_at'
      ) > 0
    else null
  end as strict_reference_free_expiry,
  case
    when proc.proname = 'process_bank_email_notification' then
      pg_catalog.strpos(
        pg_catalog.pg_get_functiondef(proc.oid),
        'if p_transaction_at >= v_request.expires_at'
      ) > 0
    else null
  end as exact_expiry_is_late,
  pg_catalog.pg_get_functiondef(proc.oid) as function_definition
from pg_catalog.pg_proc as proc
join pg_catalog.pg_namespace as namespace
  on namespace.oid = proc.pronamespace
join pg_catalog.pg_roles as owner
  on owner.oid = proc.proowner
where namespace.nspname = 'public'
  and proc.proname in (
    'enforce_guest_payment_request_rate_limits',
    'process_bank_email_notification'
  )
order by proc.proname;

select
  count(*) filter (
    where not (
      original_path ~ (
        '^' || photographer_id::text || '/' || event_id::text || '/' ||
        id::text || '-original[.](jpg|jpeg|png|webp|avif)$'
      )
    )
  ) as invalid_original_path_rows,
  count(*) filter (
    where preview_path is not null
      and preview_path <> (
        photographer_id::text || '/' || event_id::text || '/' ||
        id::text || '-preview.webp'
      )
  ) as invalid_preview_path_rows
from public.photos;

select
  count(*) filter (
    where length(btrim(full_name)) not between 1 and 80
  ) as invalid_photographer_name_rows
from public.photographers;

select
  count(*) filter (
    where (payment_request_id is null) <> (event_id is null)
  ) as invalid_transaction_request_event_pairs
from public.bank_transactions;
