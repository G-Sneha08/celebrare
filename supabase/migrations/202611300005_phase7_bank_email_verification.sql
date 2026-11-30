-- Phase 7 bank notification processing. This migration adds audit/idempotency
-- metadata and a single service-role RPC; it does not change existing RLS.
alter table public.email_events
  add column if not exists envelope_from text,
  add column if not exists worker_nonce text,
  add column if not exists worker_signed_at timestamptz;

create unique index if not exists email_events_worker_nonce_uidx
  on public.email_events (worker_nonce)
  where worker_nonce is not null;

alter table public.bank_transactions
  add column if not exists reported_bank_transaction_id text;

do $$
begin
  if not exists (
    select 1
    from pg_catalog.pg_constraint
    where conrelid = 'public.bank_transactions'::regclass
      and conname = 'bank_transactions_reported_id_not_blank'
  ) then
    alter table public.bank_transactions
      add constraint bank_transactions_reported_id_not_blank
      check (
        reported_bank_transaction_id is null
        or length(btrim(reported_bank_transaction_id)) > 0
      );
  end if;
end;
$$;

create index if not exists bank_transactions_reported_id_idx
  on public.bank_transactions (reported_bank_transaction_id)
  where reported_bank_transaction_id is not null;

create or replace function public.process_bank_email_notification(
  p_recipient_alias text,
  p_sender_email text,
  p_envelope_from text,
  p_message_id text,
  p_worker_nonce text,
  p_worker_signed_at timestamptz,
  p_authentication_result jsonb,
  p_parse_status text,
  p_parser_id text,
  p_transaction_id text,
  p_amount_paise bigint,
  p_credited_upi_id text,
  p_payer_upi_id text,
  p_payment_reference text,
  p_transaction_at timestamptz,
  p_timestamp_trustworthy boolean,
  p_is_demo boolean
)
returns table (
  email_event_id uuid,
  outcome text,
  outcome_reason text,
  transaction_status text,
  payment_request_id uuid,
  replayed boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing_event public.email_events%rowtype;
  v_photographer_id uuid;
  v_allowed_senders text[];
  v_authentication_passed boolean;
  v_email_event_id uuid;
  v_bank_transaction_id uuid;
  v_transaction_id text;
  v_amount_paise integer;
  v_credited_upi_id text;
  v_payment_reference text;
  v_candidate_ids uuid[];
  v_candidate_count integer;
  v_request public.payment_requests%rowtype;
  v_purchase_id uuid;
  v_item_count bigint;
  v_transaction_status text := 'NEEDS_REVIEW';
  v_outcome_reason text;
  v_now timestamptz := pg_catalog.clock_timestamp();
begin
  if p_worker_nonce is null
    or length(btrim(p_worker_nonce)) not between 1 and 128
    or p_worker_signed_at is null
    or abs(extract(epoch from (v_now - p_worker_signed_at))) > 300
    or p_authentication_result is null
    or pg_catalog.jsonb_typeof(p_authentication_result) <> 'object'
    or p_parse_status is null
    or p_parse_status not in ('parsed', 'unsupported')
    or p_timestamp_trustworthy is null
    or p_is_demo is null
  then
    raise exception using errcode = '22023', message = 'INVALID_NOTIFICATION';
  end if;

  select event.*
  into v_existing_event
  from public.email_events as event
  where event.worker_nonce = p_worker_nonce
    or (
      p_message_id is not null
      and event.email_message_id = p_message_id
    )
  order by event.created_at
  limit 1
  for update;

  if found then
    return query
    select
      v_existing_event.id,
      v_existing_event.outcome,
      v_existing_event.outcome_reason,
      null::text,
      null::uuid,
      true;
    return;
  end if;

  select photographer.id, photographer.bank_sender_allowlist
  into v_photographer_id, v_allowed_senders
  from public.photographers as photographer
  where photographer.incoming_email_alias =
    nullif(pg_catalog.lower(pg_catalog.btrim(p_recipient_alias)), '')
  for share;

  v_authentication_passed :=
    pg_catalog.lower(coalesce(p_authentication_result ->> 'authservId', ''))
      = 'mx.cloudflare.net'
    and pg_catalog.lower(coalesce(p_authentication_result ->> 'spf', ''))
      = 'pass'
    and pg_catalog.lower(coalesce(p_authentication_result ->> 'dkim', ''))
      = 'pass'
    and pg_catalog.lower(coalesce(p_authentication_result ->> 'dmarc', ''))
      = 'pass';

  insert into public.email_events (
    photographer_id,
    bank_sender,
    sender_email,
    envelope_from,
    recipient_alias,
    email_message_id,
    worker_nonce,
    worker_signed_at,
    authentication_passed,
    authentication_result,
    outcome
  )
  values (
    v_photographer_id,
    nullif(pg_catalog.lower(pg_catalog.btrim(p_sender_email)), ''),
    nullif(pg_catalog.lower(pg_catalog.btrim(p_sender_email)), ''),
    nullif(pg_catalog.lower(pg_catalog.btrim(p_envelope_from)), ''),
    nullif(pg_catalog.lower(pg_catalog.btrim(p_recipient_alias)), ''),
    nullif(pg_catalog.btrim(p_message_id), ''),
    p_worker_nonce,
    p_worker_signed_at,
    v_authentication_passed,
    p_authentication_result || pg_catalog.jsonb_build_object('is_demo', p_is_demo),
    'RECEIVED'
  )
  on conflict do nothing
  returning id into v_email_event_id;

  if v_email_event_id is null then
    select event.*
    into v_existing_event
    from public.email_events as event
    where event.worker_nonce = p_worker_nonce
      or (
        p_message_id is not null
        and event.email_message_id = p_message_id
      )
    order by event.created_at
    limit 1
    for update;

    if not found then
      raise exception using errcode = '23505', message = 'EMAIL_EVENT_CONFLICT';
    end if;

    return query
    select
      v_existing_event.id,
      v_existing_event.outcome,
      v_existing_event.outcome_reason,
      null::text,
      null::uuid,
      true;
    return;
  end if;

  if not v_authentication_passed then
    update public.email_events as event
    set outcome = 'AUTH_FAILED',
        outcome_reason = 'CLOUDFLARE_SPF_DKIM_DMARC_NOT_ALL_PASS'
    where event.id = v_email_event_id;

    return query
    select v_email_event_id, 'AUTH_FAILED', 'CLOUDFLARE_SPF_DKIM_DMARC_NOT_ALL_PASS',
      null::text, null::uuid, false;
    return;
  end if;

  if v_photographer_id is null then
    update public.email_events as event
    set outcome = 'NEEDS_REVIEW',
        outcome_reason = 'RECIPIENT_ALIAS_NOT_FOUND'
    where event.id = v_email_event_id;

    return query
    select v_email_event_id, 'NEEDS_REVIEW', 'RECIPIENT_ALIAS_NOT_FOUND',
      null::text, null::uuid, false;
    return;
  end if;

  if p_sender_email is null
    or not exists (
      select 1
      from pg_catalog.unnest(coalesce(v_allowed_senders, '{}'::text[]))
        as allowed(sender)
      where pg_catalog.lower(pg_catalog.btrim(allowed.sender))
        = pg_catalog.lower(pg_catalog.btrim(p_sender_email))
    )
  then
    update public.email_events as event
    set outcome = 'SENDER_REJECTED',
        outcome_reason = 'SENDER_NOT_IN_PHOTOGRAPHER_ALLOWLIST'
    where event.id = v_email_event_id;

    return query
    select v_email_event_id, 'SENDER_REJECTED',
      'SENDER_NOT_IN_PHOTOGRAPHER_ALLOWLIST', null::text, null::uuid, false;
    return;
  end if;

  v_transaction_id := nullif(pg_catalog.btrim(p_transaction_id), '');
  v_payment_reference := nullif(pg_catalog.btrim(p_payment_reference), '');
  v_amount_paise := case
    when p_amount_paise between 1 and 2147483647
      then p_amount_paise::integer
    else null
  end;
  v_credited_upi_id := case
    when p_credited_upi_id ~*
      '^[a-z0-9][a-z0-9._-]{1,253}@[a-z][a-z0-9.-]{1,62}$'
      then pg_catalog.lower(pg_catalog.btrim(p_credited_upi_id))
    else null
  end;

  insert into public.bank_transactions (
    photographer_id,
    bank_sender,
    bank_transaction_id,
    amount_paise,
    credited_upi_id,
    payer_upi_id,
    transaction_reference,
    transaction_at,
    transaction_timestamp_trustworthy,
    email_received_at,
    verification_status
  )
  values (
    v_photographer_id,
    pg_catalog.lower(pg_catalog.btrim(p_sender_email)),
    v_transaction_id,
    v_amount_paise,
    v_credited_upi_id,
    nullif(pg_catalog.lower(pg_catalog.btrim(p_payer_upi_id)), ''),
    v_payment_reference,
    p_transaction_at,
    p_timestamp_trustworthy and p_transaction_at is not null,
    v_now,
    'NEEDS_REVIEW'
  )
  on conflict (bank_transaction_id)
    where bank_transaction_id is not null
    do nothing
  returning id into v_bank_transaction_id;

  if v_bank_transaction_id is null then
    insert into public.bank_transactions (
      photographer_id,
      bank_sender,
      reported_bank_transaction_id,
      amount_paise,
      credited_upi_id,
      payer_upi_id,
      transaction_reference,
      transaction_at,
      transaction_timestamp_trustworthy,
      email_received_at,
      verification_status
    )
    values (
      v_photographer_id,
      pg_catalog.lower(pg_catalog.btrim(p_sender_email)),
      v_transaction_id,
      v_amount_paise,
      v_credited_upi_id,
      nullif(pg_catalog.lower(pg_catalog.btrim(p_payer_upi_id)), ''),
      v_payment_reference,
      p_transaction_at,
      p_timestamp_trustworthy and p_transaction_at is not null,
      v_now,
      'DUPLICATE'
    );

    update public.email_events as event
    set outcome = 'PROCESSED',
        outcome_reason = 'DUPLICATE_BANK_TRANSACTION_ID'
    where event.id = v_email_event_id;

    return query
    select v_email_event_id, 'PROCESSED', 'DUPLICATE_BANK_TRANSACTION_ID',
      'DUPLICATE', null::uuid, false;
    return;
  end if;

  if p_parse_status <> 'parsed'
    or p_parser_id is null
    or v_transaction_id is null
    or v_amount_paise is null
    or v_credited_upi_id is null
    or p_transaction_at is null
    or not p_timestamp_trustworthy
  then
    v_outcome_reason := case
      when p_parse_status <> 'parsed' or p_parser_id is null
        then 'UNSUPPORTED_BANK_FORMAT'
      when p_transaction_at is null or not p_timestamp_trustworthy
        then 'TRANSACTION_TIMESTAMP_UNTRUSTED_OR_MISSING'
      else 'TRANSACTION_FIELDS_MISSING_OR_INVALID'
    end;

    update public.bank_transactions as bank_tx
    set verification_status = 'NEEDS_REVIEW'
    where bank_tx.id = v_bank_transaction_id;

    update public.email_events as event
    set outcome = 'NEEDS_REVIEW',
        outcome_reason = v_outcome_reason
    where event.id = v_email_event_id;

    return query
    select v_email_event_id, 'NEEDS_REVIEW', v_outcome_reason,
      'NEEDS_REVIEW', null::uuid, false;
    return;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_photographer_id::text, 0)
  );

  if v_payment_reference is null then
    select pg_catalog.array_agg(candidate.id order by candidate.id)
    into v_candidate_ids
    from (
      select request.id
      from public.payment_requests as request
      where request.photographer_id = v_photographer_id
        and request.amount_paise = v_amount_paise
        and pg_catalog.lower(pg_catalog.btrim(request.payee_upi_id))
          = v_credited_upi_id
        and request.status in ('PENDING', 'EXPIRED')
      order by request.id
      for update
    ) as candidate;
  else
    select pg_catalog.array_agg(candidate.id order by candidate.id)
    into v_candidate_ids
    from (
      select request.id
      from public.payment_requests as request
      where request.photographer_id = v_photographer_id
        and request.amount_paise = v_amount_paise
        and pg_catalog.lower(pg_catalog.btrim(request.payee_upi_id))
          = v_credited_upi_id
        and pg_catalog.lower(v_payment_reference) in (
          pg_catalog.lower(request.payment_reference),
          pg_catalog.lower(request.transaction_reference)
        )
        and request.status in ('PENDING', 'EXPIRED', 'PAID', 'LATE_PAYMENT')
      order by request.id
      for update
    ) as candidate;
  end if;

  v_candidate_count := coalesce(pg_catalog.cardinality(v_candidate_ids), 0);

  if v_candidate_count <> 1 then
    v_outcome_reason := case
      when v_candidate_count > 1 then 'AMBIGUOUS_PAYMENT_REQUEST_MATCH'
      else 'NO_ELIGIBLE_PAYMENT_REQUEST_MATCH'
    end;

    update public.bank_transactions as bank_tx
    set verification_status = 'NEEDS_REVIEW'
    where bank_tx.id = v_bank_transaction_id;

    update public.email_events as event
    set outcome = 'NEEDS_REVIEW',
        outcome_reason = v_outcome_reason
    where event.id = v_email_event_id;

    return query
    select v_email_event_id, 'NEEDS_REVIEW', v_outcome_reason,
      'NEEDS_REVIEW', null::uuid, false;
    return;
  end if;

  select request.*
  into v_request
  from public.payment_requests as request
  where request.id = v_candidate_ids[1]
  for update;

  if v_request.status = 'PAID' then
    update public.bank_transactions as bank_tx
    set event_id = v_request.event_id,
        payment_request_id = v_request.id,
        verification_status = 'DUPLICATE'
    where bank_tx.id = v_bank_transaction_id;

    update public.email_events as event
    set outcome = 'PROCESSED',
        outcome_reason = 'PAYMENT_REQUEST_ALREADY_PAID'
    where event.id = v_email_event_id;

    return query
    select v_email_event_id, 'PROCESSED', 'PAYMENT_REQUEST_ALREADY_PAID',
      'DUPLICATE', v_request.id, false;
    return;
  end if;

  if p_transaction_at < v_request.created_at then
    v_outcome_reason := 'TRANSACTION_TIMESTAMP_PRECEDES_REQUEST';
    update public.bank_transactions as bank_tx
    set event_id = v_request.event_id,
        payment_request_id = v_request.id,
        verification_status = 'NEEDS_REVIEW'
    where bank_tx.id = v_bank_transaction_id;
    update public.email_events as event
    set outcome = 'NEEDS_REVIEW',
        outcome_reason = v_outcome_reason
    where event.id = v_email_event_id;

    return query
    select v_email_event_id, 'NEEDS_REVIEW', v_outcome_reason,
      'NEEDS_REVIEW', v_request.id, false;
    return;
  end if;

  if p_transaction_at > v_request.expires_at
    or v_request.status = 'LATE_PAYMENT'
  then
    v_transaction_status := 'LATE_PAYMENT';
    v_outcome_reason := 'TRANSACTION_AFTER_REQUEST_EXPIRY';

    update public.payment_requests as request
    set status = 'LATE_PAYMENT'
    where request.id = v_request.id
      and request.status in ('PENDING', 'EXPIRED');

    update public.bank_transactions as bank_tx
    set event_id = v_request.event_id,
        payment_request_id = v_request.id,
        verification_status = v_transaction_status
    where bank_tx.id = v_bank_transaction_id;

    update public.email_events as event
    set outcome = 'PROCESSED',
        outcome_reason = v_outcome_reason
    where event.id = v_email_event_id;

    return query
    select v_email_event_id, 'PROCESSED', v_outcome_reason,
      v_transaction_status, v_request.id, false;
    return;
  end if;

  if v_request.status not in ('PENDING', 'EXPIRED') then
    v_outcome_reason := 'PAYMENT_REQUEST_NOT_ELIGIBLE';
    update public.bank_transactions as bank_tx
    set event_id = v_request.event_id,
        payment_request_id = v_request.id,
        verification_status = 'NEEDS_REVIEW'
    where bank_tx.id = v_bank_transaction_id;
    update public.email_events as event
    set outcome = 'NEEDS_REVIEW',
        outcome_reason = v_outcome_reason
    where event.id = v_email_event_id;

    return query
    select v_email_event_id, 'NEEDS_REVIEW', v_outcome_reason,
      'NEEDS_REVIEW', v_request.id, false;
    return;
  end if;

  update public.payment_requests as request
  set status = 'PAID'
  where request.id = v_request.id
    and request.status in ('PENDING', 'EXPIRED');

  insert into public.purchases (
    payment_request_id,
    photographer_id,
    event_id,
    guest_email
  )
  values (
    v_request.id,
    v_request.photographer_id,
    v_request.event_id,
    v_request.guest_email
  )
  on conflict (payment_request_id) do nothing
  returning id into v_purchase_id;

  if v_purchase_id is null then
    select purchase.id
    into v_purchase_id
    from public.purchases as purchase
    where purchase.payment_request_id = v_request.id;
  end if;

  insert into public.purchase_items (
    purchase_id,
    payment_request_id,
    photographer_id,
    event_id,
    photo_id
  )
  select
    v_purchase_id,
    item.payment_request_id,
    item.photographer_id,
    item.event_id,
    item.photo_id
  from public.payment_request_items as item
  where item.payment_request_id = v_request.id
  on conflict (purchase_id, photo_id) do nothing;

  select pg_catalog.count(*)
  into v_item_count
  from public.purchase_items as item
  where item.purchase_id = v_purchase_id;

  if v_item_count = 0 then
    raise exception using errcode = 'P0001', message = 'PAYMENT_REQUEST_HAS_NO_ITEMS';
  end if;

  update public.bank_transactions as bank_tx
  set event_id = v_request.event_id,
      payment_request_id = v_request.id,
      verification_status = 'PAID'
  where bank_tx.id = v_bank_transaction_id;

  update public.email_events as event
  set outcome = 'MATCHED',
      outcome_reason = 'PAYMENT_CONFIRMED'
  where event.id = v_email_event_id;

  return query
  select v_email_event_id, 'MATCHED', 'PAYMENT_CONFIRMED',
    'PAID', v_request.id, false;
end;
$$;

revoke all on function public.process_bank_email_notification(
  text, text, text, text, text, timestamptz, jsonb, text, text, text,
  bigint, text, text, text, timestamptz, boolean, boolean
) from public, anon, authenticated;
grant execute on function public.process_bank_email_notification(
  text, text, text, text, text, timestamptz, jsonb, text, text, text,
  bigint, text, text, text, timestamptz, boolean, boolean
) to service_role;
