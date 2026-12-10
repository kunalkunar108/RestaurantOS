-- Consolidate permissive policies without changing intended access.
drop policy if exists "managers manage reservation hours" on public.branch_reservation_hours;
create policy "managers insert reservation hours" on public.branch_reservation_hours
 for insert to authenticated with check (exists(select 1 from public.tenant_memberships m where m.tenant_id=branch_reservation_hours.tenant_id and m.user_id=auth.uid() and m.is_active and m.role in ('owner','manager')));
create policy "managers update reservation hours" on public.branch_reservation_hours
 for update to authenticated using (exists(select 1 from public.tenant_memberships m where m.tenant_id=branch_reservation_hours.tenant_id and m.user_id=auth.uid() and m.is_active and m.role in ('owner','manager')))
 with check (exists(select 1 from public.tenant_memberships m where m.tenant_id=branch_reservation_hours.tenant_id and m.user_id=auth.uid() and m.is_active and m.role in ('owner','manager')));
create policy "managers delete reservation hours" on public.branch_reservation_hours
 for delete to authenticated using (exists(select 1 from public.tenant_memberships m where m.tenant_id=branch_reservation_hours.tenant_id and m.user_id=auth.uid() and m.is_active and m.role in ('owner','manager')));

drop policy if exists subscription_plans_read_active on public.subscription_plans;
drop policy if exists subscription_plans_read_subscribed on public.subscription_plans;
create policy subscription_plans_read_available on public.subscription_plans for select to authenticated
 using (is_active or is_platform_admin() or exists(
  select 1 from public.tenant_subscriptions s join public.tenant_memberships m on m.tenant_id=s.tenant_id
  where s.plan_id=subscription_plans.id and m.user_id=auth.uid() and m.is_active
 ));

drop policy if exists "members or creators read tenants" on public.tenants;
drop policy if exists tenants_platform_admin_read on public.tenants;
create policy tenants_members_creators_or_platform_read on public.tenants for select to authenticated
 using (created_by=auth.uid() or exists(select 1 from public.tenant_memberships m where m.tenant_id=tenants.id and m.user_id=auth.uid() and m.is_active) or is_platform_admin());

drop policy if exists "owners and managers update tenants" on public.tenants;
drop policy if exists tenants_platform_admin_update on public.tenants;
create policy tenants_owner_or_platform_update on public.tenants for update to authenticated
 using (private.can_manage_tenant(id) or is_platform_owner())
 with check (private.can_manage_tenant(id) or is_platform_owner());

-- These legacy overloads are internal building blocks for the public consent-aware wrappers.
revoke all on function public.create_public_reservation(text,text,text,text,integer,timestamptz,integer,text) from public,anon,authenticated;
revoke all on function public.place_public_order(text,text,text,text,jsonb,text,uuid) from public,anon,authenticated;
revoke all on function public.place_public_order_with_email(text,text,text,text,jsonb,text,text,uuid) from public,anon,authenticated;
