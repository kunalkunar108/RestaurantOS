drop policy if exists "members read branches" on public.branches;
create policy "members read branches" on public.branches
for select to authenticated
using (exists(select 1 from public.tenant_memberships m where m.tenant_id=branches.tenant_id and m.user_id=(select auth.uid()) and m.is_active));
