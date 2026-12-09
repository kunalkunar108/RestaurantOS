create or replace function private.can_manage_tenant(p_tenant_id uuid)
returns boolean language sql stable security definer set search_path=''
as $$
 select auth.uid() is not null and exists(
  select 1 from public.tenant_memberships m
  where m.tenant_id=p_tenant_id and m.user_id=auth.uid() and m.is_active and m.role in ('owner'::public.member_role,'manager'::public.member_role)
 );
$$;
revoke all on function private.can_manage_tenant(uuid) from public,anon;
grant execute on function private.can_manage_tenant(uuid) to authenticated;
drop policy if exists "owners and managers read team" on public.tenant_memberships;
create policy "owners and managers read team" on public.tenant_memberships for select to authenticated
using (private.can_manage_tenant(tenant_id));
drop policy if exists "owners manage team memberships" on public.tenant_memberships;
create policy "owners manage team memberships" on public.tenant_memberships for update to authenticated
using (private.can_manage_tenant(tenant_id) and role <> 'owner'::public.member_role)
with check (private.can_manage_tenant(tenant_id) and role <> 'owner'::public.member_role);
drop policy if exists "owners add team memberships" on public.tenant_memberships;
create policy "owners add team memberships" on public.tenant_memberships for insert to authenticated
with check (private.can_manage_tenant(tenant_id) and role <> 'owner'::public.member_role);
