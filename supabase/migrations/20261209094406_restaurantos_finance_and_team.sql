create table if not exists public.expenses (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 branch_id uuid not null,
 category text not null,
 description text not null,
 amount numeric(12,2) not null check (amount > 0),
 payment_method text not null default 'cash' check (payment_method in ('cash','upi','card','bank_transfer','other')),
 expense_date date not null default current_date,
 reference text,
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 constraint expenses_branch_tenant_fk foreign key (tenant_id,branch_id) references public.branches(tenant_id,id) on delete cascade
);
create index if not exists expenses_tenant_branch_date_idx on public.expenses(tenant_id,branch_id,expense_date desc);
alter table public.expenses enable row level security;
drop policy if exists "managers manage expenses" on public.expenses;
create policy "managers manage expenses" on public.expenses for all to authenticated
using (exists(select 1 from public.tenant_memberships m where m.tenant_id=expenses.tenant_id and m.user_id=(select auth.uid()) and m.is_active and m.role in ('owner','manager')))
with check (exists(select 1 from public.tenant_memberships m where m.tenant_id=expenses.tenant_id and m.user_id=(select auth.uid()) and m.is_active and m.role in ('owner','manager')));
create index if not exists payments_tenant_order_idx on public.payments(tenant_id,order_id,created_at desc);
create index if not exists orders_tenant_branch_created_idx on public.orders(tenant_id,branch_id,created_at desc);
