create or replace view public.customer_activity with (security_invoker=true) as
select c.id,c.tenant_id,c.full_name,c.phone,c.email,c.notes,c.created_at,
 coalesce(o.order_count,0)::integer as order_count,coalesce(o.total_spent,0::numeric) as total_spent,o.last_order_at,
 coalesce(r.reservation_count,0)::integer as reservation_count,r.last_reservation_at
from public.customers c
left join lateral (
 select count(*) filter(where orders.status<>'cancelled'::public.order_status) as order_count,
 coalesce(sum(orders.total_amount) filter(where orders.status<>'cancelled'::public.order_status),0::numeric) as total_spent,
 max(orders.created_at) as last_order_at
 from public.orders where orders.tenant_id=c.tenant_id and orders.customer_id=c.id
) o on true
left join lateral (
 select count(*) filter(where reservations.status<>'cancelled'::text) as reservation_count,
 max(reservations.reservation_at) as last_reservation_at
 from public.reservations where reservations.tenant_id=c.tenant_id and reservations.customer_id=c.id
) r on true;
grant select on public.customer_activity to authenticated;
insert into public.customers(tenant_id,full_name,phone,phone_normalized)
select distinct on(o.tenant_id,regexp_replace(coalesce(o.customer_phone,''),'[^0-9]','','g'))
 o.tenant_id,coalesce(nullif(trim(o.customer_name),''),'Guest'),trim(o.customer_phone),regexp_replace(coalesce(o.customer_phone,''),'[^0-9]','','g')
from public.orders o where length(regexp_replace(coalesce(o.customer_phone,''),'[^0-9]','','g'))>=7
order by o.tenant_id,regexp_replace(coalesce(o.customer_phone,''),'[^0-9]','','g'),o.created_at desc
on conflict(tenant_id,phone_normalized) do update set full_name=case when excluded.full_name<>'Guest' then excluded.full_name else public.customers.full_name end,phone=excluded.phone,updated_at=now();
insert into public.customers(tenant_id,full_name,phone,phone_normalized)
select distinct on(r.tenant_id,regexp_replace(coalesce(r.customer_phone,''),'[^0-9]','','g'))
 r.tenant_id,coalesce(nullif(trim(r.customer_name),''),'Guest'),trim(r.customer_phone),regexp_replace(coalesce(r.customer_phone,''),'[^0-9]','','g')
from public.reservations r where length(regexp_replace(coalesce(r.customer_phone,''),'[^0-9]','','g'))>=7
order by r.tenant_id,regexp_replace(coalesce(r.customer_phone,''),'[^0-9]','','g'),r.created_at desc
on conflict(tenant_id,phone_normalized) do update set full_name=case when excluded.full_name<>'Guest' then excluded.full_name else public.customers.full_name end,phone=excluded.phone,updated_at=now();
update public.orders o set customer_id=c.id from public.customers c where c.tenant_id=o.tenant_id and c.phone_normalized=regexp_replace(coalesce(o.customer_phone,''),'[^0-9]','','g') and length(regexp_replace(coalesce(o.customer_phone,''),'[^0-9]','','g'))>=7 and o.customer_id is distinct from c.id;
update public.reservations r set customer_id=c.id from public.customers c where c.tenant_id=r.tenant_id and c.phone_normalized=regexp_replace(coalesce(r.customer_phone,''),'[^0-9]','','g') and length(regexp_replace(coalesce(r.customer_phone,''),'[^0-9]','','g'))>=7 and r.customer_id is distinct from c.id;
