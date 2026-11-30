-- Phase 12 hardening: strict payment expiry, storage-path identity, profile
-- name bounds, and database-enforced guest payment-request rate limits.
-- Apply once after migrations 202612010001 and 202612010002.
begin;

alter table public.photographers
  add constraint photographers_full_name_length_check
  check (length(btrim(full_name)) between 1 and 80)
  not valid;

alter table public.photographers
  validate constraint photographers_full_name_length_check;

alter table public.photos
  add constraint photos_original_path_identity_check
  check (
    original_path ~ (
      '^' || photographer_id::text || '/' || event_id::text || '/' ||
      id::text || '-original[.](jpg|jpeg|png|webp|avif)$'
    )
  )
  not valid;

alter table public.photos
  validate constraint photos_original_path_identity_check;

alter table public.photos
  add constraint photos_preview_path_identity_check
  check (
    preview_path is null
    or preview_path = (
      photographer_id::text || '/' || event_id::text || '/' ||
      id::text || '-preview.webp'
    )
  )
  not valid;

alter table public.photos
  validate constraint photos_preview_path_identity_check;

alter table public.bank_transactions
  add constraint bank_transactions_request_event_pair_check
  check (
    (payment_request_id is null and event_id is null)
    or (payment_request_id is not null and event_id is not null)
  )
  not valid;

alter table public.bank_transactions
  validate constraint bank_transactions_request_event_pair_check;

create index payment_requests_guest_session_recent_idx
  on public.payment_requests (guest_session_id, created_at desc)
  where guest_session_id is not null;

create index payment_requests_guest_email_event_recent_idx
  on public.payment_requests (
    event_id,
    lower(guest_email),
    created_at desc
  );

create index purchase_items_request_photo_idx
  on public.purchase_items (payment_request_id, photo_id);

create or replace function public.enforce_guest_payment_request_rate_limits()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_session_count bigint;
  v_email_event_count bigint;
begin
  if new.guest_session_id is null then
    raise exception using errcode = 'P0001', message = 'INVALID_GUEST_SESSION';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      'payment-session:' || new.guest_session_id::text,
      0
    )
  );
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      'payment-email-event:' || new.event_id::text || ':' ||
        pg_catalog.lower(pg_catalog.btrim(new.guest_email)),
      0
    )
  );

  select pg_catalog.count(*)
  into v_session_count
  from public.payment_requests as request
  where request.guest_session_id = new.guest_session_id
    and request.created_at >= v_now - interval '1 hour'
    and request.created_at <= v_now;

  if v_session_count >= 5 then
    raise exception using errcode = 'P0001', message = 'RATE_LIMITED';
  end if;

  select pg_catalog.count(*)
  into v_email_event_count
  from public.payment_requests as request
  where request.event_id = new.event_id
    and pg_catalog.lower(request.guest_email) =
      pg_catalog.lower(pg_catalog.btrim(new.guest_email))
    and request.created_at >= v_now - interval '1 hour'
    and request.created_at <= v_now;

  if v_email_event_count >= 5 then
    raise exception using errcode = 'P0001', message = 'RATE_LIMITED';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_guest_payment_request_rate_limits()
  from public, anon, authenticated;
grant execute on function public.enforce_guest_payment_request_rate_limits()
  to service_role;

create trigger payment_requests_enforce_rate_limits
  before insert on public.payment_requests
  for each row
  execute function public.enforce_guest_payment_request_rate_limits();

-- A transaction at exactly expires_at is late; only strictly earlier
-- transactions fall inside the eligible reference-free matching window.
do $$
declare
  v_function regprocedure;
  v_definition text;
begin
  v_function := pg_catalog.to_regprocedure(
    'public.process_bank_email_notification(text,text,text,text,text,timestamptz,jsonb,text,text,text,bigint,text,text,text,timestamptz,boolean,boolean)'
  );

  if v_function is null then
    raise exception
      'Expected process_bank_email_notification function is missing.';
  end if;

  v_definition := pg_catalog.pg_get_functiondef(v_function);

  if pg_catalog.strpos(
    v_definition,
    'and p_transaction_at <= request.expires_at'
  ) > 0 then
    v_definition := pg_catalog.replace(
      v_definition,
      'and p_transaction_at <= request.expires_at',
      'and p_transaction_at < request.expires_at'
    );
  elsif pg_catalog.strpos(
    v_definition,
    'and p_transaction_at < request.expires_at'
  ) = 0 then
    raise exception
      'Could not verify the reference-free payment expiry predicate.';
  end if;

  if pg_catalog.strpos(
    v_definition,
    'if p_transaction_at > v_request.expires_at'
  ) > 0 then
    v_definition := pg_catalog.replace(
      v_definition,
      'if p_transaction_at > v_request.expires_at',
      'if p_transaction_at >= v_request.expires_at'
    );
  elsif pg_catalog.strpos(
    v_definition,
    'if p_transaction_at >= v_request.expires_at'
  ) = 0 then
    raise exception
      'Could not verify the payment expiry state-transition predicate.';
  end if;

  execute v_definition;
end;
$$;

commit;
