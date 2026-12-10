-- Fail closed when no current subscription exists and restrict all direct tenant
-- operational writes to workspaces with a usable subscription.
create or replace function public.tenant_feature_enabled(p_tenant_id uuid,p_feature_key text)
returns boolean language plpgsql stable security definer set search_path=''
as $$
declare v_plan record; v_value jsonb;
begin
  select * into v_plan from public.current_tenant_plan(p_tenant_id);
  if not found then return false; end if;
  if v_plan.plan_id is null or v_plan.status in ('pending_activation','suspended','cancelled','expired') then return false; end if;
  if v_plan.status='trial' and coalesce(v_plan.ends_at,v_plan.trial_ends_at) is not null and coalesce(v_plan.ends_at,v_plan.trial_ends_at)<=now() then return false; end if;
  if v_plan.status='active' and v_plan.ends_at is not null and v_plan.ends_at<=now() then return false; end if;
  if v_plan.status='past_due' and (v_plan.grace_until is null or v_plan.grace_until<=now()) then return false; end if;
  v_value:=v_plan.features->p_feature_key;
  if v_value is null then return true; end if;
  return v_value='true'::jsonb;
end;
$$;
revoke all on function public.tenant_feature_enabled(uuid,text) from public,anon,authenticated;
grant execute on function public.tenant_feature_enabled(uuid,text) to service_role;
do $$
declare t text;
begin
 foreach t in array array['branch_reservation_hours','branches','customers','dining_tables','expenses','inventory_items','menu_categories','menu_item_recipes','menu_items','order_inventory_consumption','order_items','orders','payments','reservations','stock_movements','tenant_integrations','tenant_memberships'] loop
  execute format('drop policy if exists "subscription writable insert" on public.%I',t);
  execute format('drop policy if exists "subscription writable update" on public.%I',t);
  execute format('drop policy if exists "subscription writable delete" on public.%I',t);
  execute format('create policy "subscription writable insert" on public.%I as restrictive for insert to authenticated with check (private.current_user_tenant_feature_enabled(tenant_id,''workspace_access''))',t);
  execute format('create policy "subscription writable update" on public.%I as restrictive for update to authenticated using (private.current_user_tenant_feature_enabled(tenant_id,''workspace_access'')) with check (private.current_user_tenant_feature_enabled(tenant_id,''workspace_access''))',t);
  execute format('create policy "subscription writable delete" on public.%I as restrictive for delete to authenticated using (private.current_user_tenant_feature_enabled(tenant_id,''workspace_access''))',t);
 end loop;
end;
$$;
comment on function public.tenant_feature_enabled(uuid,text) is 'Returns false when a tenant has no current subscription or its subscription is not usable; missing feature keys remain enabled for legacy-compatible active plans.';
