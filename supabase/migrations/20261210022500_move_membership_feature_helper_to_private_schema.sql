create or replace function private.current_user_tenant_feature_enabled(p_tenant_id uuid,p_feature_key text)
returns boolean
language plpgsql
stable
security definer
set search_path=''
as $$
begin
  if auth.uid() is null or not exists(
    select 1 from public.tenant_memberships m
    where m.tenant_id=p_tenant_id and m.user_id=auth.uid() and m.is_active=true
  ) then
    return false;
  end if;
  return public.tenant_feature_enabled(p_tenant_id,p_feature_key);
end;
$$;

revoke all on function private.current_user_tenant_feature_enabled(uuid,text) from public,anon;
grant usage on schema private to authenticated;
grant execute on function private.current_user_tenant_feature_enabled(uuid,text) to authenticated;

drop policy if exists "inventory feature entitlement" on public.inventory_items;
create policy "inventory feature entitlement" on public.inventory_items
as restrictive for all to authenticated
using (private.current_user_tenant_feature_enabled(tenant_id,'inventory'))
with check (private.current_user_tenant_feature_enabled(tenant_id,'inventory'));

drop policy if exists "recipe feature entitlement" on public.menu_item_recipes;
create policy "recipe feature entitlement" on public.menu_item_recipes
as restrictive for all to authenticated
using (private.current_user_tenant_feature_enabled(tenant_id,'inventory'))
with check (private.current_user_tenant_feature_enabled(tenant_id,'inventory'));

drop policy if exists "integration feature entitlement" on public.tenant_integrations;
create policy "integration feature entitlement" on public.tenant_integrations
as restrictive for all to authenticated
using (private.current_user_tenant_feature_enabled(tenant_id,'integrations'))
with check (private.current_user_tenant_feature_enabled(tenant_id,'integrations'));

drop policy if exists "integration logs feature entitlement" on public.integration_delivery_logs;
create policy "integration logs feature entitlement" on public.integration_delivery_logs
as restrictive for select to authenticated
using (private.current_user_tenant_feature_enabled(tenant_id,'integrations'));

drop function if exists public.current_user_tenant_feature_enabled(uuid,text);
