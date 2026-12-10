-- Server-side, role-checked reporting aggregates. Never expose report aggregates to non-managers.
create or replace function public.get_tenant_branch_report(
  p_tenant_id uuid,
  p_branch_id uuid,
  p_start_date date default (current_date - 29),
  p_end_date date default current_date
) returns jsonb
language plpgsql stable security definer set search_path=''
as $$
declare
  v_role text;
  v_start timestamptz;
  v_end timestamptz;
  v_result jsonb;
begin
  if auth.uid() is null then raise exception 'Sign in is required.'; end if;
  if p_start_date is null or p_end_date is null or p_end_date<p_start_date or p_end_date-p_start_date>365 then
    raise exception 'Choose a valid report range of up to 366 days.';
  end if;
  select m.role into v_role
  from public.tenant_memberships m
  where m.tenant_id=p_tenant_id and m.user_id=auth.uid() and m.is_active=true
    and m.role in ('owner','manager')
  limit 1;
  if v_role is null then raise exception 'Only workspace owners and managers can view reports.'; end if;
  if not public.tenant_feature_enabled(p_tenant_id,'reports') then
    raise exception 'Reports are not included in the current plan or the subscription is inactive.';
  end if;
  if not exists(select 1 from public.branches b where b.id=p_branch_id and b.tenant_id=p_tenant_id) then
    raise exception 'Branch does not belong to this workspace.';
  end if;
  v_start:=p_start_date::timestamptz;
  v_end:=(p_end_date+1)::timestamptz;
  select jsonb_build_object(
    'period',jsonb_build_object('start_date',p_start_date,'end_date',p_end_date),
    'sales',jsonb_build_object(
      'revenue',coalesce((select sum(o.total_amount) from public.orders o where o.tenant_id=p_tenant_id and o.branch_id=p_branch_id and o.created_at>=v_start and o.created_at<v_end and o.status<>'cancelled'),0),
      'orders',coalesce((select count(*) from public.orders o where o.tenant_id=p_tenant_id and o.branch_id=p_branch_id and o.created_at>=v_start and o.created_at<v_end and o.status<>'cancelled'),0),
      'average_order',coalesce((select avg(o.total_amount) from public.orders o where o.tenant_id=p_tenant_id and o.branch_id=p_branch_id and o.created_at>=v_start and o.created_at<v_end and o.status<>'cancelled'),0)
    ),
    'expenses',jsonb_build_object(
      'total',coalesce((select sum(e.amount) from public.expenses e where e.tenant_id=p_tenant_id and e.branch_id=p_branch_id and e.expense_date between p_start_date and p_end_date),0),
      'categories',coalesce((select jsonb_object_agg(x.category,x.amount) from (select e.category,sum(e.amount) amount from public.expenses e where e.tenant_id=p_tenant_id and e.branch_id=p_branch_id and e.expense_date between p_start_date and p_end_date group by e.category) x),'{}'::jsonb)
    ),
    'payment_methods',coalesce((select jsonb_object_agg(x.method,x.amount) from (select p.method,sum(p.amount) amount from public.payments p join public.orders o on o.id=p.order_id and o.tenant_id=p.tenant_id where p.tenant_id=p_tenant_id and o.branch_id=p_branch_id and p.status='recorded' and p.created_at>=v_start and p.created_at<v_end group by p.method) x),'{}'::jsonb),
    'top_items',coalesce((select jsonb_agg(jsonb_build_object('name',x.item_name,'quantity',x.quantity) order by x.quantity desc) from (select oi.item_name,sum(oi.quantity)::bigint quantity from public.order_items oi join public.orders o on o.id=oi.order_id and o.tenant_id=oi.tenant_id where oi.tenant_id=p_tenant_id and o.branch_id=p_branch_id and o.created_at>=v_start and o.created_at<v_end and o.status<>'cancelled' group by oi.item_name order by sum(oi.quantity) desc limit 8) x),'[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;
revoke all on function public.get_tenant_branch_report(uuid,uuid,date,date) from public,anon;
grant execute on function public.get_tenant_branch_report(uuid,uuid,date,date) to authenticated;
