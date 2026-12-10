create or replace function public.tenant_feature_enabled(p_tenant_id uuid,p_feature_key text)
returns boolean language plpgsql stable security definer set search_path=''
as $$
declare v_plan record;v_value jsonb;v_plan_slug text;
begin
 select * into v_plan from public.current_tenant_plan(p_tenant_id);
 if not found then return false; end if;
 if v_plan.plan_id is null or v_plan.status in ('pending_activation','suspended','cancelled','expired') then return false; end if;
 if v_plan.status='trial' and coalesce(v_plan.ends_at,v_plan.trial_ends_at) is not null and coalesce(v_plan.ends_at,v_plan.trial_ends_at)<=now() then return false; end if;
 if v_plan.status='active' and v_plan.ends_at is not null and v_plan.ends_at<=now() then return false; end if;
 if v_plan.status='past_due' and (v_plan.grace_until is null or v_plan.grace_until<=now()) then return false; end if;
 select slug into v_plan_slug from public.subscription_plans where id=v_plan.plan_id;
 v_value:=v_plan.features->p_feature_key;
 if v_value is null then return v_plan_slug='legacy'; end if;
 return v_value='true'::jsonb;
end;
$$;
revoke all on function public.tenant_feature_enabled(uuid,text) from public,anon,authenticated;
grant execute on function public.tenant_feature_enabled(uuid,text) to service_role;
comment on function public.tenant_feature_enabled(uuid,text) is 'Feature access is fail-closed for commercial plans; only the explicit legacy plan treats missing feature keys as enabled.';
