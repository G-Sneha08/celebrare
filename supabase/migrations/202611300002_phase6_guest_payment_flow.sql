-- Phase 6: atomic guest payment requests and session-scoped payment status.
-- Apply after the existing Phase 2 schema; never rerun the Phase 2 migration.

alter table public.payment_requests
  add column if not exists idempotency_key uuid,
  add column if not exists payee_upi_id text,
  add column if not exists payee_name text;

do $$
begin
  if not exists (
    select 1
    from pg_catalog.pg_constraint
    where conrelid = 'public.payment_requests'::regclass
      and conname = 'payment_requests_idempotency_snapshot_check'
  ) then
    alter table public.payment_requests
      add constraint payment_requests_idempotency_snapshot_check
      check (
        (
          idempotency_key is null
          and payee_upi_id is null
          and payee_name is null
        )
        or (
          idempotency_key is not null
          and guest_session_id is not null
          and payee_upi_id is not null
          and payee_name is not null
          and length(btrim(payee_name)) between 1 and 80
        )
      );
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_constraint
    where conrelid = 'public.payment_requests'::regclass
      and conname = 'payment_requests_payee_upi_format'
  ) then
    alter table public.payment_requests
      add constraint payment_requests_payee_upi_format
      check (
        payee_upi_id is null
        or payee_upi_id ~* '^[a-z0-9][a-z0-9._-]{1,253}@[a-z][a-z0-9.-]{1,62}$'
      );
  end if;
end;
$$;

create unique index if not exists payment_requests_idempotency_key_uidx
  on public.payment_requests (idempotency_key)
  where idempotency_key is not null;

create index if not exists payment_requests_guest_session_pending_idx
  on public.payment_requests (guest_session_id, event_id, created_at desc)
  where status = 'PENDING';

create or replace function public.create_guest_payment_request(
  p_event_slug text,
  p_photo_ids uuid[],
  p_guest_email text,
  p_guest_session_id uuid,
  p_idempotency_key uuid,
  p_expected_prices jsonb
)
returns table (
  request_id uuid,
  event_slug text,
  event_name text,
  photographer_name text,
  payee_upi_id text,
  guest_email text,
  amount_paise integer,
  payment_reference text,
  transaction_reference text,
  status text,
  created_at timestamptz,
  expires_at timestamptz,
  server_now timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_id uuid;
  v_photographer_id uuid;
  v_event_slug text;
  v_event_name text;
  v_photographer_name text;
  v_upi_id text;
  v_requested_photo_ids uuid[];
  v_expected_photo_ids uuid[];
  v_existing_photo_ids uuid[];
  v_expected_count bigint;
  v_expected_distinct_count bigint;
  v_photo_count bigint;
  v_amount_paise bigint;
  v_inserted_count bigint;
  v_created_at timestamptz;
  v_expires_at timestamptz;
  v_existing public.payment_requests%rowtype;
  v_request public.payment_requests%rowtype;
begin
  if p_event_slug is null
    or p_event_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    or p_guest_email is null
    or length(btrim(p_guest_email)) > 254
    or btrim(p_guest_email) !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    or p_guest_session_id is null
    or p_idempotency_key is null
    or p_photo_ids is null
    or pg_catalog.cardinality(p_photo_ids) < 1
    or p_expected_prices is null
    or pg_catalog.jsonb_typeof(p_expected_prices) is distinct from 'array'
  then
    raise exception using errcode = '22023', message = 'INVALID_REQUEST';
  end if;

  if pg_catalog.jsonb_array_length(p_expected_prices)
    <> pg_catalog.cardinality(p_photo_ids)
  then
    raise exception using errcode = '22023', message = 'INVALID_SELECTION';
  end if;

  select pg_catalog.array_agg(submitted.photo_id order by submitted.photo_id)
  into v_requested_photo_ids
  from pg_catalog.unnest(p_photo_ids) as submitted(photo_id);

  if v_requested_photo_ids is null
    or pg_catalog.cardinality(v_requested_photo_ids) <> pg_catalog.cardinality(p_photo_ids)
  then
    raise exception using errcode = '22023', message = 'INVALID_SELECTION';
  end if;

  select
    pg_catalog.count(*),
    pg_catalog.count(distinct expected.photo_id),
    pg_catalog.array_agg(expected.photo_id order by expected.photo_id)
  into
    v_expected_count,
    v_expected_distinct_count,
    v_expected_photo_ids
  from pg_catalog.jsonb_to_recordset(p_expected_prices)
    as expected(photo_id uuid, price_paise integer);

  if v_expected_count <> pg_catalog.cardinality(p_photo_ids)
    or v_expected_distinct_count <> v_expected_count
    or v_expected_photo_ids is distinct from v_requested_photo_ids
    or exists (
      select 1
      from pg_catalog.jsonb_to_recordset(p_expected_prices)
        as expected(photo_id uuid, price_paise integer)
      where expected.photo_id is null
        or expected.price_paise is null
        or expected.price_paise < 1
    )
  then
    raise exception using errcode = '22023', message = 'INVALID_SELECTION';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_guest_session_id::text, 0)
  );

  update public.payment_requests as request
  set status = 'EXPIRED'
  where request.guest_session_id = p_guest_session_id
    and request.status = 'PENDING'
    and request.expires_at <= pg_catalog.clock_timestamp();

  select request.*
  into v_existing
  from public.payment_requests as request
  where request.idempotency_key = p_idempotency_key
  for update;

  if found then
    select e.slug, e.name
    into v_event_slug, v_event_name
    from public.events as e
    where e.id = v_existing.event_id;

    select pg_catalog.array_agg(item.photo_id order by item.photo_id)
    into v_existing_photo_ids
    from public.payment_request_items as item
    where item.payment_request_id = v_existing.id;

    if v_existing.guest_session_id is distinct from p_guest_session_id
      or v_existing.guest_email is distinct from btrim(p_guest_email)
      or v_event_slug is distinct from p_event_slug
      or v_existing_photo_ids is distinct from v_requested_photo_ids
    then
      raise exception using errcode = 'P0001', message = 'IDEMPOTENCY_CONFLICT';
    end if;

    return query
    select
      v_existing.id,
      v_event_slug,
      v_event_name,
      v_existing.payee_name,
      v_existing.payee_upi_id,
      v_existing.guest_email,
      v_existing.amount_paise,
      v_existing.payment_reference,
      v_existing.transaction_reference,
      v_existing.status,
      v_existing.created_at,
      v_existing.expires_at,
      pg_catalog.clock_timestamp();
    return;
  end if;

  select
    e.id,
    e.photographer_id,
    e.slug,
    e.name,
    p.full_name,
    p.upi_id
  into
    v_event_id,
    v_photographer_id,
    v_event_slug,
    v_event_name,
    v_photographer_name,
    v_upi_id
  from public.events as e
  join public.photographers as p
    on p.id = e.photographer_id
  where e.slug = p_event_slug
    and e.is_active
  for share of e, p;

  if not found then
    raise exception using errcode = 'P0001', message = 'EVENT_UNAVAILABLE';
  end if;

  if v_upi_id is null or length(btrim(v_upi_id)) = 0 then
    raise exception using errcode = 'P0001', message = 'PAYEE_NOT_CONFIGURED';
  end if;

  if v_upi_id !~* '^[a-z0-9][a-z0-9._-]{1,253}@[a-z][a-z0-9.-]{1,62}$'
    or v_photographer_name is null
    or length(btrim(v_photographer_name)) not between 1 and 80
  then
    raise exception using errcode = 'P0001', message = 'INVALID_PAYEE_DETAILS';
  end if;

  perform photo.id
  from public.photos as photo
  where photo.id = any(p_photo_ids)
    and photo.photographer_id = v_photographer_id
    and photo.event_id = v_event_id
    and photo.is_visible
  order by photo.id
  for update;

  select
    pg_catalog.count(*),
    coalesce(pg_catalog.sum(photo.price_paise), 0)
  into v_photo_count, v_amount_paise
  from public.photos as photo
  where photo.id = any(p_photo_ids)
    and photo.photographer_id = v_photographer_id
    and photo.event_id = v_event_id
    and photo.is_visible;

  if v_photo_count <> pg_catalog.cardinality(p_photo_ids) then
    raise exception using errcode = 'P0001', message = 'PHOTOS_UNAVAILABLE';
  end if;

  if exists (
    select 1
    from pg_catalog.jsonb_to_recordset(p_expected_prices)
      as expected(photo_id uuid, price_paise integer)
    join public.photos as photo
      on photo.id = expected.photo_id
      and photo.photographer_id = v_photographer_id
      and photo.event_id = v_event_id
      and photo.is_visible
    where photo.price_paise <> expected.price_paise
  ) then
    raise exception using errcode = 'P0001', message = 'PRICE_CHANGED';
  end if;

  if v_amount_paise < 1 or v_amount_paise > 2147483647 then
    raise exception using errcode = 'P0001', message = 'AMOUNT_OUT_OF_RANGE';
  end if;

  select request.*
  into v_existing
  from public.payment_requests as request
  where request.guest_session_id = p_guest_session_id
    and request.event_id = v_event_id
    and request.status = 'PENDING'
    and request.expires_at > pg_catalog.clock_timestamp()
  order by request.created_at desc
  limit 1
  for update;

  if found then
    select pg_catalog.array_agg(item.photo_id order by item.photo_id)
    into v_existing_photo_ids
    from public.payment_request_items as item
    where item.payment_request_id = v_existing.id;

    if v_existing.idempotency_key is null
      or v_existing.payee_upi_id is null
      or v_existing.payee_name is null
    then
      raise exception using errcode = 'P0001', message = 'ACTIVE_REQUEST_EXISTS';
    end if;

    if v_existing.guest_email is distinct from btrim(p_guest_email)
      or v_existing_photo_ids is distinct from v_requested_photo_ids
    then
      raise exception using errcode = 'P0001', message = 'ACTIVE_REQUEST_EXISTS';
    end if;

    return query
    select
      v_existing.id,
      v_event_slug,
      v_event_name,
      v_existing.payee_name,
      v_existing.payee_upi_id,
      v_existing.guest_email,
      v_existing.amount_paise,
      v_existing.payment_reference,
      v_existing.transaction_reference,
      v_existing.status,
      v_existing.created_at,
      v_existing.expires_at,
      pg_catalog.clock_timestamp();
    return;
  end if;

  v_created_at := pg_catalog.clock_timestamp();
  v_expires_at := v_created_at + interval '5 minutes';

  insert into public.payment_requests (
    photographer_id,
    event_id,
    guest_email,
    guest_session_id,
    idempotency_key,
    payee_upi_id,
    payee_name,
    amount_paise,
    payment_reference,
    transaction_reference,
    status,
    created_at,
    expires_at
  )
  values (
    v_photographer_id,
    v_event_id,
    btrim(p_guest_email),
    p_guest_session_id,
    p_idempotency_key,
    btrim(v_upi_id),
    btrim(v_photographer_name),
    v_amount_paise::integer,
    'C' || pg_catalog.upper(pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', '')),
    'T' || pg_catalog.upper(pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', '')),
    'PENDING',
    v_created_at,
    v_expires_at
  )
  on conflict (idempotency_key) where idempotency_key is not null
  do nothing
  returning *
  into v_request;

  if not found then
    raise exception using errcode = 'P0001', message = 'IDEMPOTENCY_CONFLICT';
  end if;

  insert into public.payment_request_items (
    payment_request_id,
    photographer_id,
    event_id,
    photo_id,
    unit_price_paise
  )
  select
    v_request.id,
    v_photographer_id,
    v_event_id,
    photo.id,
    photo.price_paise
  from public.photos as photo
  where photo.id = any(p_photo_ids)
    and photo.photographer_id = v_photographer_id
    and photo.event_id = v_event_id
    and photo.is_visible;

  get diagnostics v_inserted_count = row_count;

  if v_inserted_count <> pg_catalog.cardinality(p_photo_ids) then
    raise exception using errcode = 'P0001', message = 'PHOTOS_UNAVAILABLE';
  end if;

  return query
  select
    v_request.id,
    v_event_slug,
    v_event_name,
    v_request.payee_name,
    v_request.payee_upi_id,
    v_request.guest_email,
    v_request.amount_paise,
    v_request.payment_reference,
    v_request.transaction_reference,
    v_request.status,
    v_request.created_at,
    v_request.expires_at,
    pg_catalog.clock_timestamp();
end;
$$;

create or replace function public.get_guest_payment_request(
  p_request_id uuid,
  p_guest_session_id uuid
)
returns table (
  request_id uuid,
  event_slug text,
  event_name text,
  photographer_name text,
  payee_upi_id text,
  guest_email text,
  amount_paise integer,
  payment_reference text,
  transaction_reference text,
  status text,
  created_at timestamptz,
  expires_at timestamptz,
  server_now timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := pg_catalog.clock_timestamp();
begin
  if p_request_id is null or p_guest_session_id is null then
    return;
  end if;

  update public.payment_requests as request
  set status = 'EXPIRED'
  where request.id = p_request_id
    and request.guest_session_id = p_guest_session_id
    and request.status = 'PENDING'
    and request.expires_at <= v_now;

  return query
  select
    request.id,
    e.slug,
    e.name,
    request.payee_name,
    request.payee_upi_id,
    request.guest_email,
    request.amount_paise,
    request.payment_reference,
    request.transaction_reference,
    request.status,
    request.created_at,
    request.expires_at,
    pg_catalog.clock_timestamp()
  from public.payment_requests as request
  join public.events as e
    on e.id = request.event_id
    and e.photographer_id = request.photographer_id
  where request.id = p_request_id
    and request.guest_session_id = p_guest_session_id
    and request.idempotency_key is not null
    and request.payee_upi_id is not null
    and request.payee_name is not null;
end;
$$;

revoke all on function public.create_guest_payment_request(
  text, uuid[], text, uuid, uuid, jsonb
) from public, anon, authenticated;
grant execute on function public.create_guest_payment_request(
  text, uuid[], text, uuid, uuid, jsonb
) to service_role;

revoke all on function public.get_guest_payment_request(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.get_guest_payment_request(uuid, uuid)
  to service_role;
