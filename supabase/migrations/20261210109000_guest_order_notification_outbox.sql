-- Per-tenant guest order notifications with isolated channel jobs and retry semantics.
alter table public.tenant_provider_credentials drop constraint if exists tenant_provider_credentials_provider_check;
alter table public.tenant_provider_credentials add constraint tenant_provider_credentials_provider_check check(provider in ('razorpay','brevo','meta_whatsapp'));
alter table public.orders add column if not exists customer_email text;
alter table public.orders add constraint orders_customer_email_format check(customer_email is null or customer_email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') not valid;

create table if not exists public.order_notification_outbox(
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 branch_id uuid not null references public.branches(id) on delete cascade,
 order_id uuid not null references public.orders(id) on delete cascade,
 event_type text not null check(event_type in ('order_received','order_accepted','order_preparing','order_ready','order_served','order_completed','order_cancelled')),
 channel text not null check(channel in ('email','whatsapp')),
 payload jsonb not null default '{}'::jsonb,
 delivery_status text not null default 'pending' check(delivery_status in ('pending','processing','sent','failed','skipped')),
 attempts integer not null default 0 check(attempts>=0),
 available_at timestamptz not null default now(),
 locked_at timestamptz,
 sent_at timestamptz,
 last_error text,
 provider_reference text,
 created_at timestamptz not null default now(),
 unique(order_id,event_type,channel)
);
create index if not exists order_notification_outbox_pending_idx on public.order_notification_outbox(delivery_status,available_at,created_at) where delivery_status in ('pending','failed');
alter table public.order_notification_outbox enable row level security;
revoke all on public.order_notification_outbox from public,anon,authenticated;
grant all on public.order_notification_outbox to service_role;

create or replace function public.enqueue_order_notification_event()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_event text; v_tenant text; v_branch text; v_timezone text; v_payload jsonb;
begin
 if tg_op='INSERT' then v_event:='order_received';
 elsif new.status is distinct from old.status then
  v_event:=case new.status
   when 'accepted' then 'order_accepted'
   when 'preparing' then 'order_preparing'
   when 'ready' then 'order_ready'
   when 'served' then 'order_served'
   when 'completed' then 'order_completed'
   when 'cancelled' then 'order_cancelled'
   else null end;
 else return new; end if;
 if v_event is null then return new; end if;
 select t.name,t.timezone,b.name into v_tenant,v_timezone,v_branch
 from public.tenants t join public.branches b on b.id=new.branch_id and b.tenant_id=t.id where t.id=new.tenant_id;
 v_payload:=jsonb_build_object('restaurant_name',v_tenant,'branch_name',v_branch,'timezone',coalesce(v_timezone,'Asia/Kolkata'),
  'guest_name',new.customer_name,'guest_phone',new.customer_phone,'guest_email',new.customer_email,
  'order_number',new.order_number,'order_status',new.status,'order_total',new.total_amount,'currency_code',(select currency_code from public.tenants where id=new.tenant_id));
 insert into public.order_notification_outbox(tenant_id,branch_id,order_id,event_type,channel,payload)
 values(new.tenant_id,new.branch_id,new.id,v_event,'email',v_payload),
       (new.tenant_id,new.branch_id,new.id,v_event,'whatsapp',v_payload)
 on conflict(order_id,event_type,channel) do nothing;
 return new;
end;
$$;
drop trigger if exists orders_notification_outbox_insert on public.orders;
drop trigger if exists orders_notification_outbox_status on public.orders;
create trigger orders_notification_outbox_insert after insert on public.orders for each row execute function public.enqueue_order_notification_event();
create trigger orders_notification_outbox_status after update of status on public.orders for each row when(old.status is distinct from new.status) execute function public.enqueue_order_notification_event();
revoke all on function public.enqueue_order_notification_event() from public,anon,authenticated;
grant execute on function public.enqueue_order_notification_event() to service_role;

create or replace function public.claim_order_notification_jobs(p_limit integer default 20)
returns setof public.order_notification_outbox
language plpgsql security definer set search_path=''
as $$
begin
 return query
 with picked as(
  select id from public.order_notification_outbox
  where ((delivery_status in ('pending','failed') and available_at<=now()) or (delivery_status='processing' and locked_at<now()-interval '15 minutes'))
    and attempts<5
  order by available_at,created_at
  for update skip locked limit greatest(1,least(coalesce(p_limit,20),50))
 )
 update public.order_notification_outbox q set delivery_status='processing',attempts=q.attempts+1,locked_at=now()
 from picked where q.id=picked.id returning q.*;
end;
$$;
revoke all on function public.claim_order_notification_jobs(integer) from public,anon,authenticated;
grant execute on function public.claim_order_notification_jobs(integer) to service_role;

create or replace function public.finish_order_notification_job(p_job_id uuid,p_status text,p_error text default null,p_provider_reference text default null)
returns void language plpgsql security definer set search_path=''
as $$
declare v_attempts integer;
begin
 if p_status not in ('sent','failed','skipped') then raise exception 'Invalid delivery status.'; end if;
 select attempts into v_attempts from public.order_notification_outbox where id=p_job_id for update;
 if not found then raise exception 'Notification job not found.'; end if;
 update public.order_notification_outbox set
  delivery_status=case when p_status='failed' and v_attempts>=5 then 'failed' else p_status end,
  available_at=case when p_status='failed' and v_attempts<5 then now()+make_interval(secs=>least(21600,30*power(2,greatest(v_attempts-1,0))::integer)) else available_at end,
  locked_at=null,sent_at=case when p_status='sent' then now() else sent_at end,
  last_error=left(p_error,500),provider_reference=left(p_provider_reference,200)
 where id=p_job_id;
end;
$$;
revoke all on function public.finish_order_notification_job(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.finish_order_notification_job(uuid,text,text,text) to service_role;
