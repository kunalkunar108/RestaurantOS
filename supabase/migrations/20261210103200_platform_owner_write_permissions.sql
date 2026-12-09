-- Platform owner authorization for financial and lifecycle mutations.
create or replace function public.is_platform_owner()
returns boolean
language sql
stable
security definer
set search_path=''
as $$
  select exists(
    select 1 from public.platform_admins a
    where a.user_id=(select auth.uid()) and a.role='owner'
  );
$$;
revoke all on function public.is_platform_owner() from public,anon;
grant execute on function public.is_platform_owner() to authenticated,service_role;

drop policy if exists subscription_plans_admin_insert on public.subscription_plans;
create policy subscription_plans_admin_insert on public.subscription_plans for insert to authenticated with check(public.is_platform_owner());
drop policy if exists subscription_plans_admin_update on public.subscription_plans;
create policy subscription_plans_admin_update on public.subscription_plans for update to authenticated using(public.is_platform_owner()) with check(public.is_platform_owner());
drop policy if exists subscription_plans_admin_delete on public.subscription_plans;
create policy subscription_plans_admin_delete on public.subscription_plans for delete to authenticated using(public.is_platform_owner());

drop policy if exists tenant_subscriptions_admin_insert on public.tenant_subscriptions;
create policy tenant_subscriptions_admin_insert on public.tenant_subscriptions for insert to authenticated with check(public.is_platform_owner());
drop policy if exists tenant_subscriptions_admin_update on public.tenant_subscriptions;
create policy tenant_subscriptions_admin_update on public.tenant_subscriptions for update to authenticated using(public.is_platform_owner()) with check(public.is_platform_owner());
drop policy if exists tenant_subscriptions_admin_delete on public.tenant_subscriptions;
create policy tenant_subscriptions_admin_delete on public.tenant_subscriptions for delete to authenticated using(public.is_platform_owner());

drop policy if exists subscription_payments_admin_insert on public.subscription_payments;
create policy subscription_payments_admin_insert on public.subscription_payments for insert to authenticated with check(public.is_platform_owner());
drop policy if exists subscription_payments_admin_update on public.subscription_payments;
create policy subscription_payments_admin_update on public.subscription_payments for update to authenticated using(public.is_platform_owner()) with check(public.is_platform_owner());
drop policy if exists subscription_payments_admin_delete on public.subscription_payments;
create policy subscription_payments_admin_delete on public.subscription_payments for delete to authenticated using(public.is_platform_owner());

drop policy if exists tenants_platform_admin_update on public.tenants;
create policy tenants_platform_admin_update on public.tenants for update to authenticated using(public.is_platform_owner()) with check(public.is_platform_owner());
