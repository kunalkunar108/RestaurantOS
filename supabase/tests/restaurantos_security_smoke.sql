-- Read-only database acceptance smoke tests. Run with the Supabase SQL editor or psql.
do $$
declare v_count integer;
begin
 select count(*) into v_count from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='public' and c.relkind='r' and c.relrowsecurity=false;
 if v_count>0 then raise exception 'FAIL: % public tables have RLS disabled.',v_count; end if;

 foreach v_count in array array[1] loop
  if has_table_privilege('anon','public.tenant_provider_credentials','select')
   or has_table_privilege('authenticated','public.tenant_provider_credentials','select')
   or not has_table_privilege('service_role','public.tenant_provider_credentials','select') then
   raise exception 'FAIL: tenant provider credential vault grants are not service-role only.';
  end if;
  if has_table_privilege('anon','public.payment_gateway_transactions','select')
   or has_table_privilege('authenticated','public.payment_gateway_transactions','select')
   or not has_table_privilege('service_role','public.payment_gateway_transactions','select') then
   raise exception 'FAIL: payment gateway ledger grants are not service-role only.';
  end if;
 end loop;

 select count(*) into v_count from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='public' and p.proname in ('tenant_feature_enabled','get_tenant_branch_report','place_public_order_with_email','create_public_reservation_with_consent','claim_order_notification_jobs','finish_order_notification_job')
 and p.prosecdef=true and coalesce(array_to_string(p.proconfig,','),'') like '%search_path=%';
 if v_count<6 then raise exception 'FAIL: expected security-definer functions with fixed search_path; found %.',v_count; end if;

 select count(*) into v_count from pg_policies
 where schemaname='public' and policyname in ('subscription writable insert','subscription writable update','subscription writable delete') and permissive='RESTRICTIVE';
 if v_count<51 then raise exception 'FAIL: expected at least 51 restrictive subscription write policies; found %.',v_count; end if;

 if not exists(select 1 from pg_trigger where tgrelid='public.orders'::regclass and tgname='orders_notification_outbox_insert' and not tgisinternal)
   or not exists(select 1 from pg_trigger where tgrelid='public.reservations'::regclass and tgname='reservation_notification_outbox_insert' and not tgisinternal) then
   raise exception 'FAIL: guest notification enqueue triggers are missing.';
 end if;

 if not exists(select 1 from pg_indexes where schemaname='public' and indexname='payment_gateway_one_open_checkout_per_order')
   or not exists(select 1 from pg_indexes where schemaname='public' and indexname='payments_razorpay_reference_unique') then
   raise exception 'FAIL: payment idempotency indexes are missing.';
 end if;
 if position('extensions.digest' in pg_get_functiondef('public.place_public_order(text,text,text,text,jsonb,text,uuid)'::regprocedure))=0 then
  raise exception 'FAIL: QR order phone hashing does not use the installed pgcrypto schema.';
 end if;
 if position('branch_reservation_hours' in pg_get_functiondef('public.create_public_reservation(text,text,text,text,integer,timestamptz,integer,text)'::regprocedure))=0 then
  raise exception 'FAIL: public reservation RPC does not enforce branch reservation hours.';
 end if;
 raise notice 'PASS: RestaurantOS RLS, service-role vault grants, fixed-search-path RPCs, restrictive subscription policies, guest notification triggers and payment idempotency indexes.';
end $$;
