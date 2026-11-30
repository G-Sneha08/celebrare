-- Return object paths only for photographs in a paid purchase owned by the
-- guest session. The caller must remain server-side and issue short-lived URLs.
begin;

create or replace function public.get_guest_purchased_photos(
  p_request_id uuid,
  p_guest_session_id uuid
)
returns table (
  photo_id uuid,
  photographer_id uuid,
  event_id uuid,
  original_path text,
  preview_path text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    photo.id,
    photo.photographer_id,
    photo.event_id,
    photo.original_path,
    photo.preview_path
  from public.payment_requests as request
  join public.purchases as purchase
    on purchase.payment_request_id = request.id
    and purchase.photographer_id = request.photographer_id
    and purchase.event_id = request.event_id
    and purchase.guest_email = request.guest_email
  join public.purchase_items as purchased_item
    on purchased_item.purchase_id = purchase.id
    and purchased_item.payment_request_id = request.id
    and purchased_item.photographer_id = request.photographer_id
    and purchased_item.event_id = request.event_id
  join public.payment_request_items as selected_item
    on selected_item.payment_request_id = request.id
    and selected_item.photo_id = purchased_item.photo_id
    and selected_item.photographer_id = request.photographer_id
    and selected_item.event_id = request.event_id
  join public.photos as photo
    on photo.id = purchased_item.photo_id
    and photo.photographer_id = request.photographer_id
    and photo.event_id = request.event_id
  where request.id = p_request_id
    and request.guest_session_id = p_guest_session_id
    and p_guest_session_id is not null
    and request.status = 'PAID'
  order by photo.id;
$$;

revoke all on function public.get_guest_purchased_photos(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.get_guest_purchased_photos(uuid, uuid)
  to service_role;

commit;
