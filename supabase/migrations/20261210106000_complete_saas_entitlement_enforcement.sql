-- Complete SaaS entitlement enforcement: concurrency-safe usage caps, strict
-- pending-activation behavior, and database-level reservation feature gating.
create or replace function public.enforce_tenant_plan_entitlements()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_tenant_id uuid; v_plan record; v_limit numeric; v_count bigint; v_key text;
begin
  v_tenant_id:=new.tenant_id;
  if v_tenant_id is null then return new; end if;
  if not exists(select 1 from public.tenants t where t.id=v_tenant_id and t.is_active) then
    raise exception 'This workspace is disabled. Contact CURAKART.';
  end if;
  if tg_op='UPDATE' and tg_table_name in ('branches','tenant_memberships','dining_tables') then
    if old.is_active=true or new.is_active=false then return new; end if;
  end if;
  select * into v_plan from public.current_tenant_plan(v_tenant_id);
  if not found then raise exception 'This workspace has no subscription assigned. Contact CURAKART to activate a plan.'; end if;
  if v_plan.plan_id is null or v_plan.status='pending_activation' then
    raise exception 'This workspace is awaiting subscription activation. Contact CURAKART.';
  end if;
  if v_plan.status in ('suspended','cancelled','expired') then raise exception 'This workspace subscription is not active. Contact CURAKART to reactivate it.'; end if;
  if v_plan.status='trial' and coalesce(v_plan.ends_at,v_plan.trial_ends_at) is not null and coalesce(v_plan.ends_at,v_plan.trial_ends_at)<=now() then
    raise exception 'The workspace trial has expired. Contact CURAKART to activate a plan.';
  end if;
  if v_plan.status='active' and v_plan.ends_at is not null and v_plan.ends_at<=now() then raise exception 'The workspace subscription has expired. Contact CURAKART to renew it.'; end if;
  if v_plan.status='past_due' and (v_plan.grace_until is null or v_plan.grace_until<=now()) then raise exception 'The workspace subscription is past due. Contact CURAKART to renew it.'; end if;
  if tg_table_name='branches' then v_key:='branches';
  elsif tg_table_name='tenant_memberships' then v_key:='staff';
  elsif tg_table_name='menu_items' then v_key:='menu_items';
  elsif tg_table_name='orders' then v_key:='monthly_orders';
  elsif tg_table_name='dining_tables' then v_key:='active_tables';
  elsif tg_table_name='reservations' then v_key:='monthly_reservations';
  else return new; end if;
  if v_plan.limits ? v_key and jsonb_typeof(v_plan.limits->v_key)='number' then
    v_limit:=(v_plan.limits->>v_key)::numeric;
    if v_limit>=0 then
      perform pg_advisory_xact_lock(hashtextextended(v_tenant_id::text||':'||v_key,918273));
      if tg_table_name='branches' then select count(*) into v_count from public.branches b where b.tenant_id=v_tenant_id and b.is_active;
      elsif tg_table_name='tenant_memberships' then select count(*) into v_count from public.tenant_memberships m where m.tenant_id=v_tenant_id and m.is_active;
      elsif tg_table_name='menu_items' then select count(*) into v_count from public.menu_items i where i.tenant_id=v_tenant_id;
      elsif tg_table_name='orders' then select count(*) into v_count from public.orders o where o.tenant_id=v_tenant_id and o.created_at>=date_trunc('month',now());
      elsif tg_table_name='dining_tables' then select count(*) into v_count from public.dining_tables d where d.tenant_id=v_tenant_id and d.is_active;
      else select count(*) into v_count from public.reservations r where r.tenant_id=v_tenant_id and r.created_at>=date_trunc('month',now()) and r.status<>'cancelled'; end if;
      if v_count>=v_limit then raise exception 'Your current plan limit for % (%) has been reached. Upgrade or contact CURAKART.',v_key,v_limit; end if;
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists enforce_plan_active_table_limit on public.dining_tables;
create trigger enforce_plan_active_table_limit before insert or update of is_active on public.dining_tables
for each row execute function public.enforce_tenant_plan_entitlements();
drop trigger if exists enforce_plan_monthly_reservation_limit on public.reservations;
create trigger enforce_plan_monthly_reservation_limit before insert on public.reservations
for each row execute function public.enforce_tenant_plan_entitlements();
drop policy if exists "reservation feature entitlement" on public.reservations;
create policy "reservation feature entitlement" on public.reservations as restrictive for all to authenticated
using (private.current_user_tenant_feature_enabled(tenant_id,'reservations'))
with check (private.current_user_tenant_feature_enabled(tenant_id,'reservations'));
create or replace function public.get_tenant_usage_snapshot(p_tenant_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_plan record; v_has_plan boolean:=false; v_branches bigint; v_staff bigint; v_menu_items bigint; v_monthly_orders bigint; v_active_tables bigint; v_monthly_reservations bigint;
begin
  if auth.uid() is null or not exists(select 1 from public.tenant_memberships m where m.tenant_id=p_tenant_id and m.user_id=auth.uid() and m.is_active=true) then
    raise exception 'You do not have access to this workspace.';
  end if;
  select * into v_plan from public.current_tenant_plan(p_tenant_id); v_has_plan:=found;
  select count(*) into v_branches from public.branches where tenant_id=p_tenant_id and is_active=true;
  select count(*) into v_staff from public.tenant_memberships where tenant_id=p_tenant_id and is_active=true;
  select count(*) into v_menu_items from public.menu_items where tenant_id=p_tenant_id;
  select count(*) into v_monthly_orders from public.orders where tenant_id=p_tenant_id and created_at>=date_trunc('month',now());
  select count(*) into v_active_tables from public.dining_tables where tenant_id=p_tenant_id and is_active=true;
  select count(*) into v_monthly_reservations from public.reservations where tenant_id=p_tenant_id and created_at>=date_trunc('month',now()) and status<>'cancelled';
  return jsonb_build_object(
    'subscription',case when v_has_plan then jsonb_build_object('status',v_plan.status,'ends_at',v_plan.ends_at,'trial_ends_at',v_plan.trial_ends_at,'grace_until',v_plan.grace_until) else null end,
    'limits',case when v_has_plan then v_plan.limits else '{}'::jsonb end,
    'features',case when v_has_plan then v_plan.features else '{}'::jsonb end,
    'usage',jsonb_build_object('branches',v_branches,'staff',v_staff,'menu_items',v_menu_items,'monthly_orders',v_monthly_orders,'active_tables',v_active_tables,'monthly_reservations',v_monthly_reservations),
    'feature_access',jsonb_build_object('qr_ordering',public.tenant_feature_enabled(p_tenant_id,'qr_ordering'),'reservations',public.tenant_feature_enabled(p_tenant_id,'reservations'),'inventory',public.tenant_feature_enabled(p_tenant_id,'inventory'),'integrations',public.tenant_feature_enabled(p_tenant_id,'integrations'),'reports',public.tenant_feature_enabled(p_tenant_id,'reports'))
  );
end;
$$;
revoke all on function public.get_tenant_usage_snapshot(uuid) from public,anon;
grant execute on function public.get_tenant_usage_snapshot(uuid) to authenticated,service_role;
update public.subscription_plans set description='Entry plan for single-location restaurants. Commercial pricing remains to be configured.',
 limits='{"branches":1,"staff":5,"menu_items":100,"monthly_orders":1000,"active_tables":20,"monthly_reservations":100}'::jsonb,
 features='{"qr_ordering":true,"reservations":true,"inventory":false,"integrations":false,"reports":true}'::jsonb,
 is_active=false,is_public=true,sort_order=10,updated_at=now() where slug='basic';
update public.subscription_plans set description='Growing restaurant plan with multi-branch operations and operational automation. Commercial pricing remains to be configured.',
 limits='{"branches":3,"staff":20,"menu_items":500,"monthly_orders":5000,"active_tables":100,"monthly_reservations":1000}'::jsonb,
 features='{"qr_ordering":true,"reservations":true,"inventory":true,"integrations":true,"reports":true}'::jsonb,
 is_active=false,is_public=true,sort_order=20,updated_at=now() where slug='standard';
update public.subscription_plans set description='Advanced restaurant plan with unlimited configured resource caps. Commercial pricing remains to be configured.',
 limits='{"branches":-1,"staff":-1,"menu_items":-1,"monthly_orders":-1,"active_tables":-1,"monthly_reservations":-1}'::jsonb,
 features='{"qr_ordering":true,"reservations":true,"inventory":true,"integrations":true,"reports":true}'::jsonb,
 is_active=false,is_public=true,sort_order=30,updated_at=now() where slug='premium';
comment on function public.enforce_tenant_plan_entitlements() is 'Enforces active subscription status and concurrency-safe tenant resource caps before new resource creation.';
comment on policy "reservation feature entitlement" on public.reservations is 'Restricts authenticated reservation reads and writes to tenants whose current subscription includes reservations.';
