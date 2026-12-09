create table if not exists public.platform_subscription_notification_outbox (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  subscription_id uuid not null references public.tenant_subscriptions(id) on delete cascade,
  event_type text not null check (event_type in ('trial_ending_7d','trial_ending_1d','trial_expired','renewal_7d','renewal_3d','renewal_1d','subscription_expired','grace_ending_3d','grace_ending_1d','grace_period_ended')),
  scheduled_for date not null,
  payload jsonb not null default '{}'::jsonb,
  delivery_status text not null default 'pending' check (delivery_status in ('pending','processing','sent','failed','skipped')),
  attempts integer not null default 0 check (attempts >= 0),
  available_at timestamptz not null default now(),
  locked_at timestamptz,
  sent_at timestamptz,
  provider_reference text,
  last_error text,
  created_at timestamptz not null default now(),
  unique(subscription_id,event_type,scheduled_for)
);
create index if not exists platform_subscription_notification_due_idx on public.platform_subscription_notification_outbox(delivery_status,available_at,created_at) where delivery_status in ('pending','failed');
create index if not exists platform_subscription_notification_tenant_idx on public.platform_subscription_notification_outbox(tenant_id,created_at desc);
alter table public.platform_subscription_notification_outbox enable row level security;
revoke all on public.platform_subscription_notification_outbox from public,anon,authenticated;
grant all on public.platform_subscription_notification_outbox to service_role;

create or replace function public.enqueue_due_subscription_notifications()
returns integer language plpgsql security definer set search_path=''
as $$
declare v_inserted integer:=0;
begin
  with due_events as (
    select s.id subscription_id,s.tenant_id,e.event_type,e.scheduled_for,
      jsonb_build_object('tenant_name',t.name,'plan_name',p.name,'billing_cycle',s.billing_cycle,'expiry_date',e.expiry_date) payload
    from public.tenant_subscriptions s
    join public.tenants t on t.id=s.tenant_id
    left join public.subscription_plans p on p.id=s.plan_id
    cross join lateral (
      values
      ('trial_ending_7d'::text,case when s.trial_ends_at is not null then timezone(coalesce(t.timezone,'Asia/Kolkata'),s.trial_ends_at)::date-7 end,case when s.trial_ends_at is not null then timezone(coalesce(t.timezone,'Asia/Kolkata'),s.trial_ends_at)::date end,'trial'::text),
      ('trial_ending_1d',case when s.trial_ends_at is not null then timezone(coalesce(t.timezone,'Asia/Kolkata'),s.trial_ends_at)::date-1 end,case when s.trial_ends_at is not null then timezone(coalesce(t.timezone,'Asia/Kolkata'),s.trial_ends_at)::date end,'trial'),
      ('trial_expired',case when s.trial_ends_at is not null then timezone(coalesce(t.timezone,'Asia/Kolkata'),s.trial_ends_at)::date end,case when s.trial_ends_at is not null then timezone(coalesce(t.timezone,'Asia/Kolkata'),s.trial_ends_at)::date end,'trial'),
      ('renewal_7d',case when s.ends_at is not null then timezone(coalesce(t.timezone,'Asia/Kolkata'),s.ends_at)::date-7 end,case when s.ends_at is not null then timezone(coalesce(t.timezone,'Asia/Kolkata'),s.ends_at)::date end,'active'),
      ('renewal_3d',case when s.ends_at is not null then timezone(coalesce(t.timezone,'Asia/Kolkata'),s.ends_at)::date-3 end,case when s.ends_at is not null then timezone(coalesce(t.timezone,'Asia/Kolkata'),s.ends_at)::date end,'active'),
      ('renewal_1d',case when s.ends_at is not null then timezone(coalesce(t.timezone,'Asia/Kolkata'),s.ends_at)::date-1 end,case when s.ends_at is not null then timezone(coalesce(t.timezone,'Asia/Kolkata'),s.ends_at)::date end,'active'),
      ('subscription_expired',case when s.ends_at is not null then timezone(coalesce(t.timezone,'Asia/Kolkata'),s.ends_at)::date end,case when s.ends_at is not null then timezone(coalesce(t.timezone,'Asia/Kolkata'),s.ends_at)::date end,'active'),
      ('grace_ending_3d',case when s.grace_until is not null then timezone(coalesce(t.timezone,'Asia/Kolkata'),s.grace_until)::date-3 end,case when s.grace_until is not null then timezone(coalesce(t.timezone,'Asia/Kolkata'),s.grace_until)::date end,'past_due'),
      ('grace_ending_1d',case when s.grace_until is not null then timezone(coalesce(t.timezone,'Asia/Kolkata'),s.grace_until)::date-1 end,case when s.grace_until is not null then timezone(coalesce(t.timezone,'Asia/Kolkata'),s.grace_until)::date end,'past_due'),
      ('grace_period_ended',case when s.grace_until is not null then timezone(coalesce(t.timezone,'Asia/Kolkata'),s.grace_until)::date end,case when s.grace_until is not null then timezone(coalesce(t.timezone,'Asia/Kolkata'),s.grace_until)::date end,'past_due')
    ) e(event_type,scheduled_for,expiry_date,required_status)
    where s.status=e.required_status
      and e.scheduled_for=timezone(coalesce(t.timezone,'Asia/Kolkata'),now())::date
  )
  insert into public.platform_subscription_notification_outbox(tenant_id,subscription_id,event_type,scheduled_for,payload)
  select tenant_id,subscription_id,event_type,scheduled_for,payload from due_events
  on conflict(subscription_id,event_type,scheduled_for) do nothing;
  get diagnostics v_inserted=row_count;
  return v_inserted;
end;
$$;
revoke all on function public.enqueue_due_subscription_notifications() from public,anon,authenticated;
grant execute on function public.enqueue_due_subscription_notifications() to service_role;

create or replace function public.claim_platform_subscription_notifications(p_limit integer default 25)
returns table(id uuid,tenant_id uuid,subscription_id uuid,event_type text,attempts integer,recipient_email text,tenant_name text,plan_name text,billing_cycle text,scheduled_for date,expiry_date date)
language plpgsql security definer set search_path=''
as $$
begin
  return query
  with picked as (
    select o.id from public.platform_subscription_notification_outbox o
    where ((o.delivery_status in ('pending','failed') and o.available_at<=now())
       or (o.delivery_status='processing' and o.locked_at<now()-interval '15 minutes'))
      and o.attempts<5
    order by o.available_at,o.created_at
    for update skip locked limit greatest(1,least(coalesce(p_limit,25),50))
  ), claimed as (
    update public.platform_subscription_notification_outbox o
    set delivery_status='processing',attempts=o.attempts+1,locked_at=now()
    from picked where o.id=picked.id returning o.*
  )
  select c.id,c.tenant_id,c.subscription_id,c.event_type,c.attempts,owner_user.email::text,
    coalesce(c.payload->>'tenant_name',t.name),coalesce(c.payload->>'plan_name',p.name,'RestaurantOS'),
    coalesce(c.payload->>'billing_cycle',s.billing_cycle),c.scheduled_for,nullif(c.payload->>'expiry_date','')::date
  from claimed c join public.tenants t on t.id=c.tenant_id
  join public.tenant_subscriptions s on s.id=c.subscription_id
  left join public.subscription_plans p on p.id=s.plan_id
  left join lateral (
    select u.email from public.tenant_memberships tm join auth.users u on u.id=tm.user_id
    where tm.tenant_id=c.tenant_id and tm.is_active and tm.role::text='owner'
    order by tm.created_at asc limit 1
  ) owner_user on true;
end;
$$;
revoke all on function public.claim_platform_subscription_notifications(integer) from public,anon,authenticated;
grant execute on function public.claim_platform_subscription_notifications(integer) to service_role;

create or replace function public.finish_platform_subscription_notification(p_job_id uuid,p_status text,p_error text default null,p_provider_reference text default null)
returns void language plpgsql security definer set search_path=''
as $$
declare v_job public.platform_subscription_notification_outbox%rowtype;
v_delay integer;
begin
  if p_status not in ('sent','failed','skipped') then raise exception 'Invalid notification status.'; end if;
  select * into v_job from public.platform_subscription_notification_outbox where id=p_job_id for update;
  if not found then raise exception 'Notification job not found.'; end if;
  if v_job.delivery_status<>'processing' then raise exception 'Notification job is not processing.'; end if;
  if p_status='failed' and v_job.attempts<5 then
    v_delay:=least(21600,60*power(2,greatest(v_job.attempts-1,0))::integer);
    update public.platform_subscription_notification_outbox set delivery_status='failed',available_at=now()+make_interval(secs=>v_delay),locked_at=null,last_error=left(coalesce(p_error,'Delivery failed.'),1000) where id=p_job_id;
  else
    update public.platform_subscription_notification_outbox set delivery_status=p_status,
      sent_at=case when p_status='sent' then now() else sent_at end,
      provider_reference=coalesce(p_provider_reference,provider_reference),locked_at=null,
      last_error=case when p_status='failed' then left(coalesce(p_error,'Delivery failed.'),1000) else null end
    where id=p_job_id;
  end if;
end;
$$;
revoke all on function public.finish_platform_subscription_notification(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.finish_platform_subscription_notification(uuid,text,text,text) to service_role;