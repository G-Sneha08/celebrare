-- Public galleries use a tightly scoped RPC instead of direct table grants.
-- It returns only active event details and visible preview metadata. Original
-- image paths and photographer profile data are never returned.
create or replace function public.get_public_event_gallery(p_slug text)
returns table (
  event_id uuid,
  event_slug text,
  event_name text,
  event_description text,
  event_date date,
  event_location text,
  event_is_active boolean,
  photo_id uuid,
  photo_preview_path text,
  photo_price_paise integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    e.id,
    e.slug,
    e.name,
    e.description,
    e.event_date,
    e.location,
    e.is_active,
    p.id,
    p.preview_path,
    p.price_paise
  from public.events as e
  left join public.photos as p
    on p.event_id = e.id
    and p.photographer_id = e.photographer_id
    and p.is_visible
    and p.preview_path = (
      e.photographer_id::text || '/' || e.id::text || '/' ||
      p.id::text || '-preview.webp'
    )
  where e.slug = p_slug
    and e.is_active
  order by p.created_at desc nulls last;
$$;

revoke all on function public.get_public_event_gallery(text)
  from public, anon, authenticated;
grant execute on function public.get_public_event_gallery(text)
  to service_role;
