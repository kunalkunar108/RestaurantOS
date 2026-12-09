create or replace function public.get_tenant_usage_snapshot(p_tenant_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  v_plan record;
  v_has_plan boolean:=false;
  v_branches bigint;
  v_staff bigint;
  v_menu_items bigint;
  v_monthly_orders bigint;
begin
  if auth.uid() is null or not exists (
    select 1 from public.tenant_memberships m
    where m.tenant_id=p_tenant_id and m.user_id=auth.uid() and m.is_active=true
  ) then
    raise exception 'You do not have access to this workspace.';
  end if;

  select * into v_plan from public.current_tenant_plan(p_tenant_id);
  v_has_plan:=found;
  select count(*) into v_branches from public.branches where tenant_id=p_tenant_id and is_active=true;
  select count(*) into v_staff from public.tenant_memberships where tenant_id=p_tenant_id and is_active=true;
  select count(*) into v_menu_items from public.menu_items where tenant_id=p_tenant_id;
  select count(*) into v_monthly_orders from public.orders where tenant_id=p_tenant_id
    and created_at >= date_trunc('month',now());

  return jsonb_build_object(
    'subscription',case when v_has_plan then jsonb_build_object('status',v_plan.status,'ends_at',v_plan.ends_at,'trial_ends_at',v_plan.trial_ends_at,'grace_until',v_plan.grace_until) else null end,
    'limits',case when v_has_plan then v_plan.limits else '{}'::jsonb end,
    'features',case when v_has_plan then v_plan.features else '{}'::jsonb end,
    'usage',jsonb_build_object('branches',v_branches,'staff',v_staff,'menu_items',v_menu_items,'monthly_orders',v_monthly_orders),
    'feature_access',jsonb_build_object(
      'qr_ordering',public.tenant_feature_enabled(p_tenant_id,'qr_ordering'),
      'reservations',public.tenant_feature_enabled(p_tenant_id,'reservations'),
      'inventory',public.tenant_feature_enabled(p_tenant_id,'inventory'),
      'integrations',public.tenant_feature_enabled(p_tenant_id,'integrations'),
      'reports',public.tenant_feature_enabled(p_tenant_id,'reports')
    )
  );
end;
$$;
