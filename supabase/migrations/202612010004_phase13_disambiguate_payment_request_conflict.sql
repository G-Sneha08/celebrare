-- Phase 13: avoid the RETURNS TABLE output variable shadowing the purchase
-- conflict target in the shared bank-email payment matcher.
begin;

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
    'on conflict (payment_request_id) do nothing'
  ) > 0 then
    v_definition := pg_catalog.replace(
      v_definition,
      'on conflict (payment_request_id) do nothing',
      'on conflict on constraint purchases_payment_request_id_key do nothing'
    );
  elsif pg_catalog.strpos(
    v_definition,
    'on conflict on constraint purchases_payment_request_id_key do nothing'
  ) = 0 then
    raise exception
      'Could not verify the purchase conflict target in the payment matcher.';
  end if;

  execute v_definition;
end;
$$;

commit;
