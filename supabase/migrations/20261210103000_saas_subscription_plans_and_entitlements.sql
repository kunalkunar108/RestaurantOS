-- RestaurantOS SaaS subscription catalogue, lifecycle, payments and configurable entitlements.
create table if not exists public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'owner' check (role in ('owner','support')),
  created_at timestamptz not null default now()
);
create table if not exists public.subscription_plans (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text,
  monthly_price numeric(12,2),
  yearly_price numeric(12,2),
  currency_code text not null default 'INR',
  limits jsonb not null default '{}'::jsonb,
  features jsonb not null default '{}'::jsonb,
  is_active boolean not null default false,
  is_public boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint subscription_plan_prices_nonnegative check ((monthly_price is null or monthly_price>=0) and (yearly_price is null or yearly_price>=0)),
  constraint subscription_plan_limits_object check (jsonb_typeof(limits)='object'),
  constraint subscription_plan_features_object check (jsonb_typeof(features)='object')
);
create table if not exists public.tenant_subscriptions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  plan_id uuid references public.subscription_plans(id) on delete restrict,
  status text not null default 'pending_activation' check (status in ('pending_activation','trial','active','past_due','suspended','cancelled','expired')),
  billing_cycle text not null default 'monthly' check (billing_cycle in ('monthly','yearly','custom','complimentary')),
  starts_at timestamptz,
  ends_at timestamptz,
  trial_ends_at timestamptz,
  grace_until timestamptz,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tenant_subscriptions_validity_range check (starts_at is null or ends_at is null or ends_at>starts_at),
  constraint tenant_subscriptions_id_tenant_unique unique(id,tenant_id)
);
create unique index if not exists tenant_subscriptions_one_current_idx on public.tenant_subscriptions(tenant_id)
where status in ('pending_activation','trial','active','past_due','suspended');
create index if not exists tenant_subscriptions_tenant_created_idx on public.tenant_subscriptions(tenant_id,created_at desc);

create table if not exists public.subscription_payments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  subscription_id uuid not null,
  amount numeric(12,2) not null check (amount>0),
  currency_code text not null default 'INR',
  payment_method text not null check (payment_method in ('cash','upi','bank_transfer','cheque','other')),
  reference text,
  paid_at timestamptz not null default now(),
  period_start date,
  period_end date,
  notes text,
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint subscription_payment_period_valid check (period_start is null or period_end is null or period_end>=period_start),
  constraint subscription_payments_subscription_tenant_fk foreign key(subscription_id,tenant_id)
    references public.tenant_subscriptions(id,tenant_id) on delete restrict
);
create index if not exists subscription_payments_tenant_paid_idx on public.subscription_payments(tenant_id,paid_at desc);

create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.platform_admins a where a.user_id=(select auth.uid())); $$;
create or replace function public.is_platform_owner()
returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.platform_admins a where a.user_id=(select auth.uid()) and a.role='owner'); $$;

create or replace function public.current_tenant_plan(p_tenant_id uuid)
returns table(subscription_id uuid,plan_id uuid,status text,ends_at timestamptz,trial_ends_at timestamptz,grace_until timestamptz,limits jsonb,features jsonb)
language sql stable security definer set search_path=''
as $$
  select s.id,s.plan_id,s.status,s.ends_at,s.trial_ends_at,s.grace_until,coalesce(p.limits,'{}'::jsonb),coalesce(p.features,'{}'::jsonb)
  from public.tenant_subscriptions s left join public.subscription_plans p on p.id=s.plan_id
  where s.tenant_id=p_tenant_id and s.status in ('pending_activation','trial','active','past_due','suspended')
  order by s.created_at desc limit 1;
$$;

create or replace function public.enforce_tenant_plan_entitlements()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_tenant_id uuid; v_plan record; v_limit numeric; v_count bigint; v_key text;
begin
  v_tenant_id:=new.tenant_id;
  if v_tenant_id is null then return new; end if;
  if tg_op='UPDATE' then
    if tg_table_name='branches' and (old.is_active=true or new.is_active=false) then return new; end if;
    if tg_table_name='tenant_memberships' and (old.is_active=true or new.is_active=false) then return new; end if;
  end if;
  if not exists(select 1 from public.tenants t where t.id=v_tenant_id and t.is_active) then
    raise exception 'This workspace is disabled. Contact CURAKART.';
  end if;
  select * into v_plan from public.current_tenant_plan(v_tenant_id);
  if not found or v_plan.plan_id is null or v_plan.status='pending_activation' then return new; end if;
  if v_plan.status in ('suspended','cancelled','expired') then
    raise exception 'This workspace subscription is not active. Contact CURAKART to reactivate it.';
  end if;
  if v_plan.status='trial' and coalesce(v_plan.ends_at,v_plan.trial_ends_at) is not null and coalesce(v_plan.ends_at,v_plan.trial_ends_at)<=now() then
    raise exception 'The workspace trial has expired. Contact CURAKART to activate a plan.';
  end if;
  if v_plan.status='active' and v_plan.ends_at is not null and v_plan.ends_at<=now() then
    raise exception 'The workspace subscription has expired. Contact CURAKART to renew it.';
  end if;
  if v_plan.status='past_due' and (v_plan.grace_until is null or v_plan.grace_until<=now()) then
    raise exception 'The workspace subscription is past due. Contact CURAKART to renew it.';
  end if;
  if tg_table_name='branches' then v_key:='branches';
  elsif tg_table_name='tenant_memberships' then v_key:='staff';
  elsif tg_table_name='menu_items' then v_key:='menu_items';
  elsif tg_table_name='orders' then v_key:='monthly_orders';
  else return new; end if;
  if v_plan.limits ? v_key and jsonb_typeof(v_plan.limits->v_key)='number' then
    v_limit:=(v_plan.limits->>v_key)::numeric;
    if v_limit>=0 then
      if tg_table_name='branches' then select count(*) into v_count from public.branches b where b.tenant_id=v_tenant_id and b.is_active;
      elsif tg_table_name='tenant_memberships' then select count(*) into v_count from public.tenant_memberships m where m.tenant_id=v_tenant_id and m.is_active;
      elsif tg_table_name='menu_items' then select count(*) into v_count from public.menu_items i where i.tenant_id=v_tenant_id;
      else select count(*) into v_count from public.orders o where o.tenant_id=v_tenant_id and o.created_at>=date_trunc('month',now()); end if;
      if v_count>=v_limit then raise exception 'Your current plan limit for % (%) has been reached. Upgrade or contact CURAKART.',v_key,v_limit; end if;
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.touch_subscription_updated_at()
returns trigger language plpgsql set search_path=''
as $$ begin new.updated_at=now(); return new; end; $$;

drop trigger if exists enforce_plan_branch_limit on public.branches;
create trigger enforce_plan_branch_limit before insert or update of is_active on public.branches for each row execute function public.enforce_tenant_plan_entitlements();
drop trigger if exists enforce_plan_staff_limit on public.tenant_memberships;
create trigger enforce_plan_staff_limit before insert or update of is_active on public.tenant_memberships for each row execute function public.enforce_tenant_plan_entitlements();
drop trigger if exists enforce_plan_menu_item_limit on public.menu_items;
create trigger enforce_plan_menu_item_limit before insert on public.menu_items for each row execute function public.enforce_tenant_plan_entitlements();
drop trigger if exists enforce_plan_monthly_order_limit on public.orders;
create trigger enforce_plan_monthly_order_limit before insert on public.orders for each row execute function public.enforce_tenant_plan_entitlements();
drop trigger if exists subscription_plans_touch_updated_at on public.subscription_plans;
create trigger subscription_plans_touch_updated_at before update on public.subscription_plans for each row execute function public.touch_subscription_updated_at();
drop trigger if exists tenant_subscriptions_touch_updated_at on public.tenant_subscriptions;
create trigger tenant_subscriptions_touch_updated_at before update on public.tenant_subscriptions for each row execute function public.touch_subscription_updated_at();

alter table public.platform_admins enable row level security;
alter table public.subscription_plans enable row level security;
alter table public.tenant_subscriptions enable row level security;
alter table public.subscription_payments enable row level security;

drop policy if exists platform_admins_read_self on public.platform_admins;
create policy platform_admins_read_self on public.platform_admins for select to authenticated using(user_id=(select auth.uid()) or public.is_platform_admin());

drop policy if exists subscription_plans_read_active on public.subscription_plans;
create policy subscription_plans_read_active on public.subscription_plans for select to authenticated using(is_active or public.is_platform_admin());
drop policy if exists subscription_plans_read_subscribed on public.subscription_plans;
create policy subscription_plans_read_subscribed on public.subscription_plans for select to authenticated using (
  exists(select 1 from public.tenant_subscriptions s join public.tenant_memberships m on m.tenant_id=s.tenant_id
    where s.plan_id=subscription_plans.id and m.user_id=(select auth.uid()) and m.is_active)
);
drop policy if exists subscription_plans_admin_insert on public.subscription_plans;
create policy subscription_plans_admin_insert on public.subscription_plans for insert to authenticated with check(public.is_platform_owner());
drop policy if exists subscription_plans_admin_update on public.subscription_plans;
create policy subscription_plans_admin_update on public.subscription_plans for update to authenticated using(public.is_platform_owner()) with check(public.is_platform_owner());
drop policy if exists subscription_plans_admin_delete on public.subscription_plans;
create policy subscription_plans_admin_delete on public.subscription_plans for delete to authenticated using(public.is_platform_owner());

drop policy if exists tenant_subscriptions_read_member on public.tenant_subscriptions;
create policy tenant_subscriptions_read_member on public.tenant_subscriptions for select to authenticated using (
  public.is_platform_admin() or exists(select 1 from public.tenant_memberships m where m.tenant_id=tenant_subscriptions.tenant_id and m.user_id=(select auth.uid()) and m.is_active)
);
drop policy if exists tenant_subscriptions_admin_insert on public.tenant_subscriptions;
create policy tenant_subscriptions_admin_insert on public.tenant_subscriptions for insert to authenticated with check(public.is_platform_owner());
drop policy if exists tenant_subscriptions_admin_update on public.tenant_subscriptions;
create policy tenant_subscriptions_admin_update on public.tenant_subscriptions for update to authenticated using(public.is_platform_owner()) with check(public.is_platform_owner());
drop policy if exists tenant_subscriptions_admin_delete on public.tenant_subscriptions;
create policy tenant_subscriptions_admin_delete on public.tenant_subscriptions for delete to authenticated using(public.is_platform_owner());

drop policy if exists subscription_payments_read_owner on public.subscription_payments;
create policy subscription_payments_read_owner on public.subscription_payments for select to authenticated using (
  public.is_platform_admin() or exists(select 1 from public.tenant_memberships m where m.tenant_id=subscription_payments.tenant_id and m.user_id=(select auth.uid()) and m.is_active and m.role='owner')
);
drop policy if exists subscription_payments_admin_insert on public.subscription_payments;
create policy subscription_payments_admin_insert on public.subscription_payments for insert to authenticated with check(public.is_platform_owner());
drop policy if exists subscription_payments_admin_update on public.subscription_payments;
create policy subscription_payments_admin_update on public.subscription_payments for update to authenticated using(public.is_platform_owner()) with check(public.is_platform_owner());
drop policy if exists subscription_payments_admin_delete on public.subscription_payments;
create policy subscription_payments_admin_delete on public.subscription_payments for delete to authenticated using(public.is_platform_owner());

revoke all on public.platform_admins,public.subscription_plans,public.tenant_subscriptions,public.subscription_payments from anon,public;
grant select on public.platform_admins to authenticated;
grant select,insert,update,delete on public.subscription_plans,public.tenant_subscriptions,public.subscription_payments to authenticated;
grant all on public.platform_admins,public.subscription_plans,public.tenant_subscriptions,public.subscription_payments to service_role;
revoke all on function public.is_platform_admin() from public,anon;
grant execute on function public.is_platform_admin() to authenticated,service_role;
revoke all on function public.is_platform_owner() from public,anon;
grant execute on function public.is_platform_owner() to authenticated,service_role;
revoke all on function public.current_tenant_plan(uuid) from public,anon,authenticated;
grant execute on function public.current_tenant_plan(uuid) to service_role;
revoke all on function public.enforce_tenant_plan_entitlements() from public,anon,authenticated;

insert into public.subscription_plans(slug,name,description,monthly_price,yearly_price,limits,features,is_active,is_public,sort_order)
values
 ('basic','Basic','Entry plan. Configure commercial terms before publishing.',null,null,'{}'::jsonb,'{}'::jsonb,false,true,10),
 ('standard','Standard','Growing restaurant plan. Configure commercial terms before publishing.',null,null,'{}'::jsonb,'{}'::jsonb,false,true,20),
 ('premium','Premium','Advanced restaurant plan. Configure commercial terms before publishing.',null,null,'{}'::jsonb,'{}'::jsonb,false,true,30),
 ('legacy','Existing workspace','Compatibility plan for workspaces created before subscription management.',null,null,'{}'::jsonb,'{}'::jsonb,true,false,0)
on conflict(slug) do nothing;

insert into public.tenant_subscriptions(tenant_id,plan_id,status,billing_cycle,notes)
select t.id,p.id,'active','complimentary','Legacy workspace preserved during SaaS subscription rollout.'
from public.tenants t cross join public.subscription_plans p
where p.slug='legacy' and not exists(
  select 1 from public.tenant_subscriptions s where s.tenant_id=t.id and s.status in ('pending_activation','trial','active','past_due','suspended')
);
