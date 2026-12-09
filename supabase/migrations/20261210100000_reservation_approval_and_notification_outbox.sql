-- Controlled reservation status transitions and notification outbox.
create table if not exists public.reservation_notification_outbox (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  reservation_id uuid not null references public.reservations(id) on delete cascade,
  event_type text not null check (event_type in ('reservation_requested','reservation_confirmed','reservation_cancelled','reservation_seated','reservation_completed')),
  payload jsonb not null default '{}'::jsonb,
  delivery_status text not null default 'pending' check (delivery_status in ('pending','processing','sent','failed','skipped')),
  attempts integer not null default 0 check (attempts >= 0),
  available_at timestamptz not null default now(),
  locked_at timestamptz,
  sent_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  unique (reservation_id,event_type)
);
create index if not exists reservation_notification_outbox_pending_idx
  on public.reservation_notification_outbox(delivery_status,available_at,created_at)
  where delivery_status in ('pending','failed');
create index if not exists reservation_notification_outbox_tenant_idx
  on public.reservation_notification_outbox(tenant_id,created_at desc);
alter table public.reservation_notification_outbox enable row level security;
revoke all on public.reservation_notification_outbox from public,anon,authenticated;
grant all on public.reservation_notification_outbox to service_role;

create or replace function public.enqueue_reservation_notification_event()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
declare
  v_event text;
  v_tenant_name text;
  v_branch_name text;
  v_timezone text;
begin
  if tg_op='INSERT' then
    v_event := 'reservation_requested';
  elsif new.status is distinct from old.status then
    v_event := case new.status
      when 'confirmed' then 'reservation_confirmed'
      when 'cancelled' then 'reservation_cancelled'
      when 'seated' then 'reservation_seated'
      when 'completed' then 'reservation_completed'
      else null
    end;
  else
    return new;
  end if;
  if v_event is null then return new; end if;

  select t.name,t.timezone,b.name
    into v_tenant_name,v_timezone,v_branch_name
  from public.tenants t
  join public.branches b on b.id=new.branch_id and b.tenant_id=t.id
  where t.id=new.tenant_id;

  insert into public.reservation_notification_outbox
    (tenant_id,branch_id,reservation_id,event_type,payload)
  values
    (new.tenant_id,new.branch_id,new.id,v_event,
      jsonb_build_object(
        'restaurant_name',v_tenant_name,
        'branch_name',v_branch_name,
        'timezone',coalesce(v_timezone,'Asia/Kolkata'),
        'guest_name',new.customer_name,
        'guest_phone',new.customer_phone,
        'party_size',new.party_size,
        'reservation_at',new.reservation_at,
        'duration_minutes',new.duration_minutes,
        'status',new.status,
        'notes',new.notes
      ))
  on conflict (reservation_id,event_type) do nothing;
  return new;
end;
$$;
drop trigger if exists reservation_notification_outbox_insert on public.reservations;
drop trigger if exists reservation_notification_outbox_status on public.reservations;
create trigger reservation_notification_outbox_insert
  after insert on public.reservations
  for each row execute function public.enqueue_reservation_notification_event();
create trigger reservation_notification_outbox_status
  after update of status on public.reservations
  for each row when (old.status is distinct from new.status)
  execute function public.enqueue_reservation_notification_event();
revoke all on function public.enqueue_reservation_notification_event() from public,anon,authenticated;
grant execute on function public.enqueue_reservation_notification_event() to service_role;

create or replace function public.update_reservation_status(p_reservation_id uuid,p_status text)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_reservation public.reservations%rowtype;
  v_role text;
begin
  if auth.uid() is null then raise exception 'Sign in is required.'; end if;
  if p_status not in ('confirmed','seated','completed','cancelled') then
    raise exception 'Unsupported reservation status.';
  end if;

  select m.role into v_role
  from public.tenant_memberships m
  join public.reservations r on r.tenant_id=m.tenant_id
  where r.id=p_reservation_id and m.user_id=auth.uid() and m.is_active
    and m.role in ('owner','manager','cashier','waiter')
  limit 1;
  if v_role is null then raise exception 'You do not have permission to manage this reservation.'; end if;

  select * into v_reservation from public.reservations
  where id=p_reservation_id for update;
  if not found then raise exception 'Reservation not found.'; end if;

  if not (
    (v_reservation.status='pending' and p_status in ('confirmed','cancelled'))
    or (v_reservation.status='confirmed' and p_status in ('seated','cancelled'))
    or (v_reservation.status='seated' and p_status='completed')
  ) then
    raise exception 'This reservation cannot move from % to %.',v_reservation.status,p_status;
  end if;

  update public.reservations set status=p_status where id=p_reservation_id;
  return jsonb_build_object('id',p_reservation_id,'status',p_status);
end;
$$;
revoke all on function public.update_reservation_status(uuid,text) from public,anon;
grant execute on function public.update_reservation_status(uuid,text) to authenticated;

-- Status changes must go through the validated RPC so every transition is audited and queued.
revoke update,delete on public.reservations from public,anon,authenticated;
grant select,insert on public.reservations to authenticated;
