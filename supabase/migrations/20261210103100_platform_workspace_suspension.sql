-- Platform workspace suspension and plan limit lifecycle hardening.
alter table public.tenant_memberships add column if not exists platform_suspended boolean not null default false;

create or replace function public.sync_platform_workspace_suspension()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
  if old.is_active is distinct from new.is_active then
    if new.is_active=false then
      update public.tenant_memberships set is_active=false,platform_suspended=true
      where tenant_id=new.id and is_active=true and platform_suspended=false;
    else
      update public.tenant_memberships set is_active=true,platform_suspended=false
      where tenant_id=new.id and platform_suspended=true;
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists tenants_sync_platform_suspension on public.tenants;
create trigger tenants_sync_platform_suspension after update of is_active on public.tenants
for each row execute function public.sync_platform_workspace_suspension();

drop policy if exists tenants_platform_admin_read on public.tenants;
create policy tenants_platform_admin_read on public.tenants for select to authenticated using(public.is_platform_admin());
drop policy if exists tenants_platform_admin_update on public.tenants;
create policy tenants_platform_admin_update on public.tenants for update to authenticated using(public.is_platform_owner()) with check(public.is_platform_owner());

-- The current_tenant_plan helper is only for trusted trigger execution, not client-side tenant lookups.
revoke all on function public.current_tenant_plan(uuid) from public,anon,authenticated;
grant execute on function public.current_tenant_plan(uuid) to service_role;

revoke all on function public.sync_platform_workspace_suspension() from public,anon,authenticated;
