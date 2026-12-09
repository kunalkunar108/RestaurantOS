-- Customer CRM: tenant-scoped customer profiles linked automatically to orders and reservations.
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  full_name text not null,
  phone text not null,
  phone_normalized text not null,
  email text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customers_tenant_id_id_key unique (tenant_id, id),
  constraint customers_tenant_phone_key unique (tenant_id, phone_normalized),
  constraint customers_phone_normalized_check check (length(phone_normalized) >= 7)
);

alter table public.orders add column if not exists customer_id uuid;
alter table public.reservations add column if not exists customer_id uuid;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'orders_customer_tenant_fk') then
    alter table public.orders add constraint orders_customer_tenant_fk
      foreign key (tenant_id, customer_id) references public.customers(tenant_id, id) on delete set null (customer_id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'reservations_customer_tenant_fk') then
    alter table public.reservations add constraint reservations_customer_tenant_fk
      foreign key (tenant_id, customer_id) references public.customers(tenant_id, id) on delete set null (customer_id);
  end if;
end $$;

create index if not exists customers_tenant_name_idx on public.customers(tenant_id, full_name);
create index if not exists orders_customer_id_idx on public.orders(tenant_id, customer_id);
create index if not exists reservations_customer_id_idx on public.reservations(tenant_id, customer_id);

alter table public.customers enable row level security;
grant select, insert, update, delete on public.customers to authenticated;

drop policy if exists "members manage customers" on public.customers;
create policy "members manage customers" on public.customers
for all to authenticated
using (
  exists (
    select 1 from public.tenant_memberships m
    where m.tenant_id = customers.tenant_id
      and m.user_id = (select auth.uid())
      and m.is_active
  )
)
with check (
  exists (
    select 1 from public.tenant_memberships m
    where m.tenant_id = customers.tenant_id
      and m.user_id = (select auth.uid())
      and m.is_active
  )
);

create or replace function public.sync_customer_from_guest_record()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_phone_normalized text;
  v_customer_id uuid;
begin
  v_phone_normalized := regexp_replace(coalesce(new.customer_phone, ''), '[^0-9]', '', 'g');

  if length(v_phone_normalized) < 7 then
    new.customer_id := null;
    return new;
  end if;

  insert into public.customers (tenant_id, full_name, phone, phone_normalized)
  values (new.tenant_id, coalesce(nullif(trim(new.customer_name), ''), 'Guest'), trim(new.customer_phone), v_phone_normalized)
  on conflict (tenant_id, phone_normalized)
  do update set
    full_name = case
      when excluded.full_name <> 'Guest' then excluded.full_name
      else public.customers.full_name
    end,
    phone = excluded.phone,
    updated_at = now()
  returning id into v_customer_id;

  new.customer_id := v_customer_id;
  return new;
end;
$$;
revoke all on function public.sync_customer_from_guest_record() from public, anon, authenticated;

drop trigger if exists orders_sync_customer on public.orders;
create trigger orders_sync_customer
before insert or update of customer_name, customer_phone
on public.orders
for each row execute function public.sync_customer_from_guest_record();

drop trigger if exists reservations_sync_customer on public.reservations;
create trigger reservations_sync_customer
before insert or update of customer_name, customer_phone
on public.reservations
for each row execute function public.sync_customer_from_guest_record();

create or replace view public.customer_activity
with (security_invoker = true)
as
select
  c.id, c.tenant_id, c.full_name, c.phone, c.email, c.notes, c.created_at,
  coalesce(o.order_count, 0)::integer as order_count,
  coalesce(o.total_spent, 0)::numeric as total_spent,
  o.last_order_at,
  coalesce(r.reservation_count, 0)::integer as reservation_count,
  r.last_reservation_at
from public.customers c
left join lateral (
  select count(*) filter (where status <> 'cancelled') as order_count,
         coalesce(sum(total_amount) filter (where status <> 'cancelled'), 0) as total_spent,
         max(created_at) as last_order_at
  from public.orders
  where tenant_id = c.tenant_id and customer_id = c.id
) o on true
left join lateral (
  select count(*) filter (where status <> 'cancelled') as reservation_count,
         max(reservation_at) as last_reservation_at
  from public.reservations
  where tenant_id = c.tenant_id and customer_id = c.id
) r on true;

grant select on public.customer_activity to authenticated;

-- Attach existing bookings and any existing phone-number orders to customer profiles.
update public.reservations
set customer_phone = customer_phone
where customer_phone is not null and customer_phone <> '';

update public.orders
set customer_phone = customer_phone
where customer_phone is not null and customer_phone <> '';
