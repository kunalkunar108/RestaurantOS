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