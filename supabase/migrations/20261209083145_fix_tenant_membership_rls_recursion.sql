create schema if not exists private;
revoke all on schema private from public,anon;
grant usage on schema private to authenticated;
create or replace function private.is_tenant_creator(p_tenant_id uuid)
returns boolean language sql stable security definer set search_path=''
as $$
 select auth.uid() is not null and exists(select 1 from public.tenants t where t.id=p_tenant_id and t.created_by=auth.uid());
$$;
revoke all on function private.is_tenant_creator(uuid) from public,anon;
grant execute on function private.is_tenant_creator(uuid) to authenticated;
drop policy if exists "owners add themselves to own tenants" on public.tenant_memberships;
create policy "owners add themselves to own tenants" on public.tenant_memberships
for insert to authenticated with check(user_id=(select auth.uid()) and role='owner'::public.member_role and private.is_tenant_creator(tenant_id));
