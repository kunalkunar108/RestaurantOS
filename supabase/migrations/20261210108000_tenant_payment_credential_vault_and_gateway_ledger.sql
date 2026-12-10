-- Tenant-scoped encrypted provider credentials and Razorpay payment reconciliation.
create table if not exists public.tenant_provider_credentials (
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 provider text not null check (provider in ('razorpay')),
 ciphertext text not null,
 iv text not null,
 auth_tag text not null,
 updated_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 primary key (tenant_id,provider)
);
alter table public.tenant_provider_credentials enable row level security;
revoke all on public.tenant_provider_credentials from public,anon,authenticated;
grant all on public.tenant_provider_credentials to service_role;

create table if not exists public.payment_gateway_transactions (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 order_id uuid not null,
 provider text not null check(provider='razorpay'),
 gateway_order_id text not null unique,
 gateway_payment_id text unique,
 amount numeric(12,2) not null check(amount>0),
 currency_code text not null default 'INR',
 status text not null default 'created' check(status in ('created','paid','failed','refunded')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint payment_gateway_order_tenant_fk foreign key(order_id,tenant_id) references public.orders(id,tenant_id) on delete cascade
);
create index if not exists payment_gateway_transactions_tenant_idx on public.payment_gateway_transactions(tenant_id,created_at desc);
alter table public.payment_gateway_transactions enable row level security;
revoke all on public.payment_gateway_transactions from public,anon,authenticated;
grant all on public.payment_gateway_transactions to service_role;

alter table public.payments drop constraint if exists payments_method_check;
alter table public.payments add constraint payments_method_check check(method in ('cash','upi','card','other','razorpay'));
