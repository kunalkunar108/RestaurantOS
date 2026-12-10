drop policy if exists "managers insert reservation hours" on public.branch_reservation_hours;
create policy "managers insert reservation hours" on public.branch_reservation_hours for insert to authenticated
with check (exists(select 1 from public.tenant_memberships m where m.tenant_id=branch_reservation_hours.tenant_id and m.user_id=(select auth.uid()) and m.is_active and m.role in ('owner','manager')));
drop policy if exists "managers update reservation hours" on public.branch_reservation_hours;
create policy "managers update reservation hours" on public.branch_reservation_hours for update to authenticated
using (exists(select 1 from public.tenant_memberships m where m.tenant_id=branch_reservation_hours.tenant_id and m.user_id=(select auth.uid()) and m.is_active and m.role in ('owner','manager')))
with check (exists(select 1 from public.tenant_memberships m where m.tenant_id=branch_reservation_hours.tenant_id and m.user_id=(select auth.uid()) and m.is_active and m.role in ('owner','manager')));
drop policy if exists "managers delete reservation hours" on public.branch_reservation_hours;
create policy "managers delete reservation hours" on public.branch_reservation_hours for delete to authenticated
using (exists(select 1 from public.tenant_memberships m where m.tenant_id=branch_reservation_hours.tenant_id and m.user_id=(select auth.uid()) and m.is_active and m.role in ('owner','manager')));

drop policy if exists subscription_plans_read_available on public.subscription_plans;
create policy subscription_plans_read_available on public.subscription_plans for select to authenticated
using (is_active or (select public.is_platform_admin()) or exists(
 select 1 from public.tenant_subscriptions s join public.tenant_memberships m on m.tenant_id=s.tenant_id
 where s.plan_id=subscription_plans.id and m.user_id=(select auth.uid()) and m.is_active
));

drop policy if exists tenants_members_creators_or_platform_read on public.tenants;
create policy tenants_members_creators_or_platform_read on public.tenants for select to authenticated
using (created_by=(select auth.uid()) or exists(select 1 from public.tenant_memberships m where m.tenant_id=tenants.id and m.user_id=(select auth.uid()) and m.is_active) or (select public.is_platform_admin()));
