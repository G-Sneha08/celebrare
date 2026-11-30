-- Retrieve payment items only when the caller supplies the guest session
-- bound to the request. This avoids granting direct table access.
create or replace function public.get_guest_payment_request_items(
  p_request_id uuid,
  p_guest_session_id uuid
)
returns table (
  photo_id uuid,
  unit_price_paise integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    item.photo_id,
    item.unit_price_paise
  from public.payment_requests as request
  join public.payment_request_items as item
    on item.payment_request_id = request.id
  where request.id = p_request_id
    and request.guest_session_id = p_guest_session_id
    and request.idempotency_key is not null
    and request.payee_upi_id is not null
    and request.payee_name is not null
  order by item.photo_id;
$$;

revoke all on function public.get_guest_payment_request_items(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.get_guest_payment_request_items(uuid, uuid)
  to service_role;
