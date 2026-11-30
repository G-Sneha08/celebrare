-- Celebrare Phase 2: core schema, ownership policies, and private originals.
-- Apply this migration once to the target Supabase project.

create table public.photographers (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (length(btrim(full_name)) > 0),
  email text not null,
  upi_id text,
  bank_sender_allowlist text[] not null default '{}'::text[],
  incoming_email_alias text not null unique
    default replace(gen_random_uuid()::text, '-', ''),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint photographers_upi_id_format check (
    upi_id is null
    or upi_id ~* '^[a-z0-9][a-z0-9._-]{1,253}@[a-z][a-z0-9.-]{1,62}$'
  )
);

create unique index photographers_email_lower_uidx
  on public.photographers (lower(email));

create table public.events (
  id uuid primary key default gen_random_uuid(),
  photographer_id uuid not null references public.photographers (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 120),
  description text,
  event_date date,
  location text,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint events_id_photographer_id_unique unique (id, photographer_id)
);

create index events_photographer_created_idx
  on public.events (photographer_id, created_at desc);
create index events_active_slug_idx
  on public.events (slug) where is_active;

create table public.photos (
  id uuid primary key default gen_random_uuid(),
  photographer_id uuid not null,
  event_id uuid not null,
  original_path text not null,
  preview_path text,
  price_paise integer not null check (price_paise > 0),
  is_visible boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint photos_event_owner_fk
    foreign key (event_id, photographer_id)
    references public.events (id, photographer_id) on delete cascade,
  constraint photos_original_path_owner check (
    original_path ~ (
      '^' || photographer_id::text || '/' || event_id::text || '/[^/]+$'
    )
  ),
  constraint photos_id_owner_event_unique
    unique (id, photographer_id, event_id)
);

create index photos_event_created_idx
  on public.photos (photographer_id, event_id, created_at desc);

create table public.payment_requests (
  id uuid primary key default gen_random_uuid(),
  photographer_id uuid not null,
  event_id uuid not null,
  guest_email text not null,
  guest_session_id uuid,
  amount_paise integer not null check (amount_paise > 0),
  currency text not null default 'INR' check (currency = 'INR'),
  payment_reference text not null unique,
  transaction_reference text not null unique,
  status text not null default 'PENDING'
    check (status in (
      'PENDING',
      'PAID',
      'EXPIRED',
      'REJECTED',
      'DUPLICATE',
      'LATE_PAYMENT',
      'NEEDS_REVIEW'
    )),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '5 minutes'),
  updated_at timestamptz not null default now(),
  constraint payment_requests_event_owner_fk
    foreign key (event_id, photographer_id)
    references public.events (id, photographer_id) on delete cascade,
  constraint payment_requests_id_owner_event_unique
    unique (id, photographer_id, event_id),
  constraint payment_requests_exact_expiry
    check (expires_at = created_at + interval '5 minutes')
);

create index payment_requests_photographer_created_idx
  on public.payment_requests (photographer_id, created_at desc);
create index payment_requests_event_created_idx
  on public.payment_requests (event_id, created_at desc);
create index payment_requests_pending_expiry_idx
  on public.payment_requests (expires_at)
  where status = 'PENDING';

create table public.payment_request_items (
  payment_request_id uuid not null,
  photographer_id uuid not null,
  event_id uuid not null,
  photo_id uuid not null,
  unit_price_paise integer not null check (unit_price_paise > 0),
  created_at timestamptz not null default now(),
  primary key (payment_request_id, photo_id),
  constraint payment_request_items_request_owner_fk
    foreign key (payment_request_id, photographer_id, event_id)
    references public.payment_requests (id, photographer_id, event_id)
    on delete cascade,
  constraint payment_request_items_photo_owner_fk
    foreign key (photo_id, photographer_id, event_id)
    references public.photos (id, photographer_id, event_id)
    on delete restrict
);

create index payment_request_items_photo_idx
  on public.payment_request_items (photo_id);

create table public.bank_transactions (
  id uuid primary key default gen_random_uuid(),
  photographer_id uuid not null references public.photographers (id) on delete cascade,
  event_id uuid,
  payment_request_id uuid,
  bank_sender text,
  bank_transaction_id text,
  amount_paise integer check (amount_paise is null or amount_paise > 0),
  credited_upi_id text,
  payer_upi_id text,
  transaction_reference text,
  transaction_at timestamptz,
  transaction_timestamp_trustworthy boolean not null default false,
  email_received_at timestamptz,
  verification_status text not null default 'NEEDS_REVIEW'
    check (verification_status in (
      'PENDING',
      'PAID',
      'EXPIRED',
      'REJECTED',
      'DUPLICATE',
      'LATE_PAYMENT',
      'NEEDS_REVIEW'
    )),
  created_at timestamptz not null default now(),
  constraint bank_transactions_event_owner_fk
    foreign key (event_id, photographer_id)
    references public.events (id, photographer_id) on delete restrict,
  constraint bank_transactions_request_owner_fk
    foreign key (payment_request_id, photographer_id, event_id)
    references public.payment_requests (id, photographer_id, event_id)
    on delete restrict,
  constraint bank_transactions_id_not_blank check (
    bank_transaction_id is null or length(btrim(bank_transaction_id)) > 0
  )
);

create unique index bank_transactions_bank_id_uidx
  on public.bank_transactions (bank_transaction_id)
  where bank_transaction_id is not null;
create index bank_transactions_photographer_created_idx
  on public.bank_transactions (photographer_id, created_at desc);
create index bank_transactions_request_idx
  on public.bank_transactions (payment_request_id)
  where payment_request_id is not null;

create table public.email_events (
  id uuid primary key default gen_random_uuid(),
  photographer_id uuid references public.photographers (id) on delete set null,
  bank_sender text,
  sender_email text,
  recipient_alias text,
  email_message_id text unique,
  authentication_passed boolean not null default false,
  authentication_result jsonb not null default '{}'::jsonb,
  received_at timestamptz not null default now(),
  outcome text not null default 'NEEDS_REVIEW'
    check (outcome in (
      'RECEIVED',
      'AUTH_FAILED',
      'SENDER_REJECTED',
      'NEEDS_REVIEW',
      'MATCHED',
      'PROCESSED'
    )),
  outcome_reason text,
  created_at timestamptz not null default now()
);

create index email_events_photographer_received_idx
  on public.email_events (photographer_id, received_at desc);

create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  payment_request_id uuid not null unique,
  photographer_id uuid not null,
  event_id uuid not null,
  guest_email text not null,
  created_at timestamptz not null default now(),
  constraint purchases_request_owner_event_fk
    foreign key (payment_request_id, photographer_id, event_id)
    references public.payment_requests (id, photographer_id, event_id)
    on delete restrict,
  constraint purchases_id_request_owner_event_unique
    unique (id, payment_request_id, photographer_id, event_id)
);

create index purchases_photographer_created_idx
  on public.purchases (photographer_id, created_at desc);

create table public.purchase_items (
  purchase_id uuid not null,
  payment_request_id uuid not null,
  photographer_id uuid not null,
  event_id uuid not null,
  photo_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (purchase_id, photo_id),
  constraint purchase_items_purchase_request_owner_fk
    foreign key (purchase_id, payment_request_id, photographer_id, event_id)
    references public.purchases (id, payment_request_id, photographer_id, event_id)
    on delete cascade,
  constraint purchase_items_request_photo_fk
    foreign key (payment_request_id, photo_id)
    references public.payment_request_items (payment_request_id, photo_id)
    on delete restrict
);

create index purchase_items_photo_idx
  on public.purchase_items (photo_id);

-- Auth metadata is user-controlled input. The trigger validates it through
-- table constraints and owns profile creation; clients cannot insert profiles.
create or replace function public.create_photographer_for_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  photographer_name text;
  photographer_upi_id text;
begin
  if new.email is null then
    return new;
  end if;

  photographer_name := coalesce(
    nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(split_part(new.email, '@', 1), ''),
    'Photographer'
  );
  photographer_upi_id := nullif(btrim(new.raw_user_meta_data ->> 'upi_id'), '');

  insert into public.photographers (id, full_name, email, upi_id)
  values (new.id, photographer_name, new.email, photographer_upi_id)
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke all on function public.create_photographer_for_auth_user() from public;

create trigger on_auth_user_created_create_photographer
  after insert on auth.users
  for each row execute function public.create_photographer_for_auth_user();

-- Existing email-auth users receive a profile as part of this migration.
insert into public.photographers (id, full_name, email, upi_id)
select
  users.id,
  coalesce(
    nullif(btrim(users.raw_user_meta_data ->> 'full_name'), ''),
    nullif(split_part(users.email, '@', 1), ''),
    'Photographer'
  ),
  users.email,
  nullif(btrim(users.raw_user_meta_data ->> 'upi_id'), '')
from auth.users as users
where users.email is not null
on conflict (id) do nothing;

create or replace function public.sync_photographer_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is not null and new.email is distinct from old.email then
    update public.photographers
    set email = new.email, updated_at = now()
    where id = new.id;
  end if;

  return new;
end;
$$;

revoke all on function public.sync_photographer_email() from public;

create trigger on_auth_user_email_updated_sync_photographer
  after update of email on auth.users
  for each row execute function public.sync_photographer_email();

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger photographers_set_updated_at
  before update on public.photographers
  for each row execute function public.set_updated_at();
create trigger events_set_updated_at
  before update on public.events
  for each row execute function public.set_updated_at();
create trigger photos_set_updated_at
  before update on public.photos
  for each row execute function public.set_updated_at();
create trigger payment_requests_set_updated_at
  before update on public.payment_requests
  for each row execute function public.set_updated_at();

alter table public.photographers enable row level security;
alter table public.events enable row level security;
alter table public.photos enable row level security;
alter table public.payment_requests enable row level security;
alter table public.payment_request_items enable row level security;
alter table public.bank_transactions enable row level security;
alter table public.email_events enable row level security;
alter table public.purchases enable row level security;
alter table public.purchase_items enable row level security;

create policy "Photographers can read their own profile"
  on public.photographers for select to authenticated
  using (id = (select auth.uid()));
create policy "Photographers can update editable profile fields"
  on public.photographers for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy "Photographers manage their own events"
  on public.events for all to authenticated
  using (photographer_id = (select auth.uid()))
  with check (photographer_id = (select auth.uid()));
create policy "Photographers manage their own photos"
  on public.photos for all to authenticated
  using (photographer_id = (select auth.uid()))
  with check (photographer_id = (select auth.uid()));

create policy "Photographers can read their own payment requests"
  on public.payment_requests for select to authenticated
  using (photographer_id = (select auth.uid()));
create policy "Photographers can read their own payment request items"
  on public.payment_request_items for select to authenticated
  using (
    exists (
      select 1
      from public.payment_requests as requests
      where requests.id = payment_request_items.payment_request_id
        and requests.photographer_id = (select auth.uid())
    )
  );
create policy "Photographers can read their own bank transactions"
  on public.bank_transactions for select to authenticated
  using (photographer_id = (select auth.uid()));
create policy "Photographers can read their own email events"
  on public.email_events for select to authenticated
  using (photographer_id = (select auth.uid()));
create policy "Photographers can read their own purchases"
  on public.purchases for select to authenticated
  using (photographer_id = (select auth.uid()));
create policy "Photographers can read their own purchase items"
  on public.purchase_items for select to authenticated
  using (photographer_id = (select auth.uid()));

revoke all on table
  public.photographers,
  public.events,
  public.photos,
  public.payment_requests,
  public.payment_request_items,
  public.bank_transactions,
  public.email_events,
  public.purchases,
  public.purchase_items
from anon, authenticated;

grant select on table
  public.photographers,
  public.events,
  public.photos,
  public.payment_requests,
  public.payment_request_items,
  public.bank_transactions,
  public.email_events,
  public.purchases,
  public.purchase_items
to authenticated;

grant update (full_name, upi_id) on public.photographers to authenticated;
grant insert, update, delete on public.events, public.photos to authenticated;

-- Originals remain private. Object keys must be:
-- <photographer-uuid>/<event-uuid>/<photo-uuid>-original.<extension>
insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'photo-originals',
  'photo-originals',
  false,
  52428800,
  array['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/heic']::text[]
)
on conflict (id) do update
set
  name = excluded.name,
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.can_access_photo_original(
  object_key text,
  require_existing_event boolean default true
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select auth.uid()) is not null
    and split_part(object_key, '/', 1) = (select auth.uid())::text
    and (
      not require_existing_event
      or exists (
        select 1
        from public.events as event
        where event.id::text = split_part(object_key, '/', 2)
          and event.photographer_id = (select auth.uid())
      )
    );
$$;

revoke all on function public.can_access_photo_original(text, boolean) from public;
grant execute on function public.can_access_photo_original(text, boolean)
  to anon, authenticated;

create policy "Photographers read originals in their own events"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'photo-originals'
    and public.can_access_photo_original(name)
  );

-- Restrictive policies ensure an older, broader storage policy cannot
-- accidentally make this private bucket readable or writable by guests.
create policy "Restrict original reads to the owning photographer"
  on storage.objects as restrictive for select to anon, authenticated
  using (
    bucket_id <> 'photo-originals'
    or public.can_access_photo_original(name)
  );

create policy "Photographers upload originals to their own events"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'photo-originals'
    and public.can_access_photo_original(name)
  );

create policy "Restrict original uploads to the owning photographer"
  on storage.objects as restrictive for insert to anon, authenticated
  with check (
    bucket_id <> 'photo-originals'
    or public.can_access_photo_original(name)
  );

create policy "Photographers update originals in their own events"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'photo-originals'
    and public.can_access_photo_original(name)
  )
  with check (
    bucket_id = 'photo-originals'
    and public.can_access_photo_original(name)
  );

create policy "Restrict original updates to the owning photographer"
  on storage.objects as restrictive for update to anon, authenticated
  using (
    bucket_id <> 'photo-originals'
    or public.can_access_photo_original(name)
  )
  with check (
    bucket_id <> 'photo-originals'
    or public.can_access_photo_original(name)
  );

create policy "Photographers delete only their own original objects"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'photo-originals'
    and public.can_access_photo_original(name, false)
  );

create policy "Restrict original deletes to the owning photographer"
  on storage.objects as restrictive for delete to anon, authenticated
  using (
    bucket_id <> 'photo-originals'
    or public.can_access_photo_original(name, false)
  );
