drop policy if exists "owners and managers update tenants" on public.tenants;
create policy "owners and managers update tenants" on public.tenants
for update to authenticated
using (private.can_manage_tenant(id))
with check (private.can_manage_tenant(id));
