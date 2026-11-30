-- DEMO ONLY: run manually in a development Supabase project after creating
-- two Auth users through the app with these exact names and example UPI IDs.
-- Never use this seed or the demo sender in a production project.
begin;

do $$
declare
  photographer_one_ids uuid[];
  photographer_two_ids uuid[];
  photographer_one_id uuid;
  photographer_two_id uuid;
begin
  select array_agg(id)
  into photographer_one_ids
  from public.photographers
  where full_name = 'Demo Photographer One'
    and upi_id = 'demo1@upi';

  select array_agg(id)
  into photographer_two_ids
  from public.photographers
  where full_name = 'Demo Photographer Two'
    and upi_id = 'demo2@upi';

  if coalesce(cardinality(photographer_one_ids), 0) <> 1
    or coalesce(cardinality(photographer_two_ids), 0) <> 1
  then
    raise exception
      'Create exactly one Auth account each for Demo Photographer One (demo1@upi) and Demo Photographer Two (demo2@upi) before running this seed.';
  end if;

  photographer_one_id := photographer_one_ids[1];
  photographer_two_id := photographer_two_ids[1];

  if exists (
    select 1
    from public.events
    where slug in (
      'demo-one-gallery-one',
      'demo-one-gallery-two',
      'demo-two-gallery-one',
      'demo-two-gallery-two'
    )
      and photographer_id not in (photographer_one_id, photographer_two_id)
  ) then
    raise exception 'A DEMO event slug is already owned by another photographer.';
  end if;

  update public.photographers
  set full_name = 'Demo Photographer One',
      upi_id = 'demo1@upi',
      bank_sender_allowlist = array['demo-bank@demo.invalid']::text[]
  where id = photographer_one_id;

  update public.photographers
  set full_name = 'Demo Photographer Two',
      upi_id = 'demo2@upi',
      bank_sender_allowlist = array['demo-bank@demo.invalid']::text[]
  where id = photographer_two_id;

  insert into public.events (
    photographer_id, name, description, slug, is_active
  )
  values
    (
      photographer_one_id,
      'DEMO ONLY - Photographer One Gallery One',
      'Fictional development gallery. Upload test photographs before creating a demo payment request.',
      'demo-one-gallery-one',
      true
    ),
    (
      photographer_one_id,
      'DEMO ONLY - Photographer One Gallery Two',
      'Fictional development gallery. Upload test photographs before creating a demo payment request.',
      'demo-one-gallery-two',
      true
    ),
    (
      photographer_two_id,
      'DEMO ONLY - Photographer Two Gallery One',
      'Fictional development gallery. Upload test photographs before creating a demo payment request.',
      'demo-two-gallery-one',
      true
    ),
    (
      photographer_two_id,
      'DEMO ONLY - Photographer Two Gallery Two',
      'Fictional development gallery. Upload test photographs before creating a demo payment request.',
      'demo-two-gallery-two',
      true
    )
  on conflict (slug) do update
  set
    name = excluded.name,
    description = excluded.description,
    is_active = excluded.is_active
  where events.photographer_id = excluded.photographer_id;
end;
$$;

commit;
