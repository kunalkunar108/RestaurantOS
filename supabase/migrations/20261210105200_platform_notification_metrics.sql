create or replace function public.get_platform_metrics()
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_result jsonb;
begin
  if (select auth.uid()) is null or not public.is_platform_admin() then
    raise exception 'Platform administrator access required.';
  end if;
  select jsonb_build_object(
    'workspace_total',(select count(*) from public.tenants),
    'workspace_active',(select count(*) from public.tenants where is_active),
    'workspace_suspended',(select count(*) from public.tenants where not is_active),
    'subscription_active',(select count(*) from public.tenant_subscriptions where status='active'),
    'subscription_trial',(select count(*) from public.tenant_subscriptions where status='trial'),
    'subscription_past_due',(select count(*) from public.tenant_subscriptions where status='past_due'),
    'subscription_pending',(select count(*) from public.tenant_subscriptions where status='pending_activation'),
    'recorded_collections',(select coalesce(sum(amount),0) from public.subscription_payments),
    'payment_record_count',(select count(*) from public.subscription_payments),
    'monthly_plan_value_estimate',(select coalesce(sum(case when s.billing_cycle='monthly' then p.monthly_price when s.billing_cycle='yearly' then p.yearly_price/12 else null end),0)
      from public.tenant_subscriptions s join public.subscription_plans p on p.id=s.plan_id
      where s.status='active' and (s.ends_at is null or s.ends_at>now()) and p.is_active),
    'notification_pending',(select count(*) from public.platform_subscription_notification_outbox where delivery_status='pending'),
    'notification_processing',(select count(*) from public.platform_subscription_notification_outbox where delivery_status='processing'),
    'notification_sent',(select count(*) from public.platform_subscription_notification_outbox where delivery_status='sent'),
    'notification_failed',(select count(*) from public.platform_subscription_notification_outbox where delivery_status='failed'),
    'notification_skipped',(select count(*) from public.platform_subscription_notification_outbox where delivery_status='skipped')
  ) into v_result;
  return v_result;
end;
$$;
revoke all on function public.get_platform_metrics() from public,anon;
grant execute on function public.get_platform_metrics() to authenticated,service_role;