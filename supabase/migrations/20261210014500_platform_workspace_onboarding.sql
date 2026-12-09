create or replace function public.provision_restaurant_workspace(
  p_name text,
  p_slug text,
  p_business_kind text,
  p_email text,
  p_phone text,
  p_owner_user_id uuid,
  p_branch_name text,
  p_branch_slug text,
  p_city text default null,
  p_plan_id uuid default null,
  p_subscription_status text default 'pending_activation'
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_tenant_id uuid;
  v_branch_id uuid;
  v_subscription_id uuid;
  v_plan_active boolean;
begin
  if nullif(trim(p_name),'') is null or nullif(trim(p_slug),'') is null
     or nullif(trim(p_email),'') is null or p_owner_user_id is null
     or nullif(trim(p_branch_name),'') is null or nullif(trim(p_branch_slug),'') is null then
    raise exception 'Restaurant, owner email, owner account and first branch are required.';
  end if;
  if p_business_kind not in ('restaurant','cafe') then
    raise exception 'Choose restaurant or cafe as the business type.';
  end if;
  if p_subscription_status not in ('pending_activation','trial','active') then
    raise exception 'Initial subscription status must be pending activation, trial or active.';
  end if;
  if p_plan_id is not null then
    select is_active into v_plan_active from public.subscription_plans where id=p_plan_id;
    if coalesce(v_plan_active,false)=false then
      raise exception 'The selected subscription plan is not active.';
    end if;
  elsif p_subscription_status <> 'pending_activation' then
    raise exception 'Choose an active plan before activating or trialling a subscription.';
  end if;

  insert into public.tenants(name,slug,business_kind,email,phone,created_by)
  values(trim(p_name),lower(trim(p_slug)),p_business_kind::public.business_kind,lower(trim(p_email)),nullif(trim(p_phone),''),p_owner_user_id)
  returning id into v_tenant_id;

  insert into public.branches(tenant_id,name,slug,city)
  values(v_tenant_id,trim(p_branch_name),lower(trim(p_branch_slug)),nullif(trim(p_city),''))
  returning id into v_branch_id;

  insert into public.tenant_memberships(tenant_id,user_id,role,is_active)
  values(v_tenant_id,p_owner_user_id,'owner',true);

  insert into public.tenant_subscriptions(tenant_id,plan_id,status,billing_cycle,starts_at,created_by,updated_by,notes)
  values(v_tenant_id,p_plan_id,p_subscription_status,
    case when p_plan_id is null then 'complimentary' else 'custom' end,
    now(),p_owner_user_id,p_owner_user_id,
    case when p_plan_id is null then 'Created by CURAKART onboarding; plan assignment pending.' else 'Created by CURAKART onboarding.' end)
  returning id into v_subscription_id;

  return jsonb_build_object(
    'tenant_id',v_tenant_id,
    'branch_id',v_branch_id,
    'subscription_id',v_subscription_id,
    'tenant_slug',lower(trim(p_slug)),
    'branch_slug',lower(trim(p_branch_slug))
  );
end;
$$;

revoke all on function public.provision_restaurant_workspace(text,text,text,text,text,uuid,text,text,text,uuid,text) from public,anon,authenticated;
grant execute on function public.provision_restaurant_workspace(text,text,text,text,text,uuid,text,text,text,uuid,text) to service_role;
