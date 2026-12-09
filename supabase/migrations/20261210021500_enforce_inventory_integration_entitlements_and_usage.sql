grant execute on function public.tenant_feature_enabled(uuid,text) to authenticated,service_role;

drop policy if exists "inventory feature entitlement" on public.inventory_items;
create policy "inventory feature entitlement" on public.inventory_items
as restrictive for all to authenticated
using (public.tenant_feature_enabled(tenant_id,'inventory'))
with check (public.tenant_feature_enabled(tenant_id,'inventory'));

drop policy if exists "recipe feature entitlement" on public.menu_item_recipes;
create policy "recipe feature entitlement" on public.menu_item_recipes
as restrictive for all to authenticated
using (public.tenant_feature_enabled(tenant_id,'inventory'))
with check (public.tenant_feature_enabled(tenant_id,'inventory'));

drop policy if exists "integration feature entitlement" on public.tenant_integrations;
create policy "integration feature entitlement" on public.tenant_integrations
as restrictive for all to authenticated
using (public.tenant_feature_enabled(tenant_id,'integrations'))
with check (public.tenant_feature_enabled(tenant_id,'integrations'));

drop policy if exists "integration logs feature entitlement" on public.integration_delivery_logs;
create policy "integration logs feature entitlement" on public.integration_delivery_logs
as restrictive for select to authenticated
using (public.tenant_feature_enabled(tenant_id,'integrations'));

create or replace function public.get_tenant_usage_snapshot(p_tenant_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  v_plan record;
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
  select count(*) into v_branches from public.branches where tenant_id=p_tenant_id and is_active=true;
  select count(*) into v_staff from public.tenant_memberships where tenant_id=p_tenant_id and is_active=true;
  select count(*) into v_menu_items from public.menu_items where tenant_id=p_tenant_id;
  select count(*) into v_monthly_orders from public.orders where tenant_id=p_tenant_id
    and created_at >= date_trunc('month',now());

  return jsonb_build_object(
    'subscription',case when found then jsonb_build_object('status',v_plan.status,'ends_at',v_plan.ends_at,'trial_ends_at',v_plan.trial_ends_at,'grace_until',v_plan.grace_until) else null end,
    'limits',case when found then v_plan.limits else '{}'::jsonb end,
    'features',case when found then v_plan.features else '{}'::jsonb end,
    'usage',jsonb_build_object(
      'branches',v_branches,
      'staff',v_staff,
      'menu_items',v_menu_items,
      'monthly_orders',v_monthly_orders
    ),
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

revoke all on function public.get_tenant_usage_snapshot(uuid) from public,anon;
grant execute on function public.get_tenant_usage_snapshot(uuid) to authenticated,service_role;
