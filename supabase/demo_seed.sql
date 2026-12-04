-- DEMO ONLY: run manually in a development Supabase project after creating
-- Auth users through the app for demo@gmail.com and demo2@gmail.com.
-- Never use this seed or the demo sender in a production project.
begin;

do $$
declare
  photographer_one_auth_ids uuid[];
  photographer_two_auth_ids uuid[];
  photographer_one_ids uuid[];
  photographer_two_ids uuid[];
  photographer_one_id uuid;
  photographer_two_id uuid;
  conflicting_slug text;
begin
  select array_agg(auth_user.id)
  into photographer_one_auth_ids
  from auth.users as auth_user
  where lower(auth_user.email) = lower('demo@gmail.com');

  select array_agg(auth_user.id)
  into photographer_two_auth_ids
  from auth.users as auth_user
  where lower(auth_user.email) = lower('demo2@gmail.com');

  if coalesce(cardinality(photographer_one_auth_ids), 0) <> 1 then
    raise exception
      'Expected exactly one Auth account for demo@gmail.com; found %.',
      coalesce(cardinality(photographer_one_auth_ids), 0);
  end if;

  if coalesce(cardinality(photographer_two_auth_ids), 0) <> 1 then
    raise exception
      'Expected exactly one Auth account for demo2@gmail.com; found %.',
      coalesce(cardinality(photographer_two_auth_ids), 0);
  end if;

  select array_agg(photographer.id)
  into photographer_one_ids
  from auth.users as auth_user
  join public.photographers as photographer
    on photographer.id = auth_user.id
  where auth_user.id = photographer_one_auth_ids[1]
    and lower(auth_user.email) = lower('demo@gmail.com');

  select array_agg(photographer.id)
  into photographer_two_ids
  from auth.users as auth_user
  join public.photographers as photographer
    on photographer.id = auth_user.id
  where auth_user.id = photographer_two_auth_ids[1]
    and lower(auth_user.email) = lower('demo2@gmail.com');

  if coalesce(cardinality(photographer_one_ids), 0) <> 1 then
    raise exception
      'Expected exactly one photographer profile linked to demo@gmail.com; found %.',
      coalesce(cardinality(photographer_one_ids), 0);
  end if;

  if coalesce(cardinality(photographer_two_ids), 0) <> 1 then
    raise exception
      'Expected exactly one photographer profile linked to demo2@gmail.com; found %.',
      coalesce(cardinality(photographer_two_ids), 0);
  end if;

  photographer_one_id := photographer_one_ids[1];
  photographer_two_id := photographer_two_ids[1];

  select slug
  into conflicting_slug
  from public.events
  where slug in (
    'demo-one-account-gallery-one',
    'demo-one-account-gallery-two',
    'demo-two-gallery-one',
    'demo-two-gallery-two'
  )
    and photographer_id is distinct from
      case slug
        when 'demo-one-account-gallery-one' then photographer_one_id
        when 'demo-one-account-gallery-two' then photographer_one_id
        when 'demo-two-gallery-one' then photographer_two_id
        when 'demo-two-gallery-two' then photographer_two_id
      end
  limit 1;

  if found then
    raise exception
      'Demo event slug "%" is owned by a photographer other than its intended owner.',
      conflicting_slug;
  end if;

  insert into public.events (
    photographer_id, name, description, slug, is_active
  )
  values
    (
      photographer_one_id,
      'DEMO ONLY - Photographer One Gallery One',
      'Fictional development gallery. Upload test photographs before creating a demo payment request.',
      'demo-one-account-gallery-one',
      true
    ),
    (
      photographer_one_id,
      'DEMO ONLY - Photographer One Gallery Two',
      'Fictional development gallery. Upload test photographs before creating a demo payment request.',
      'demo-one-account-gallery-two',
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
  on conflict (slug) do nothing;
end;
$$;

commit;
