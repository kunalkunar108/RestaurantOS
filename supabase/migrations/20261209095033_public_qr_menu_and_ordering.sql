create or replace function public.get_public_menu(p_tenant_slug text,p_branch_slug text default null)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_tenant public.tenants%rowtype; v_branch public.branches%rowtype; v_result jsonb;
begin
 select * into v_tenant from public.tenants where slug=p_tenant_slug and is_active=true limit 1;
 if not found then return null; end if;
 select * into v_branch from public.branches where tenant_id=v_tenant.id and is_active=true and (p_branch_slug is null or slug=p_branch_slug) order by created_at limit 1;
 if not found then return null; end if;
 select jsonb_build_object(
  'tenant',jsonb_build_object('name',v_tenant.name,'kind',v_tenant.business_kind),
  'branch',jsonb_build_object('id',v_branch.id,'name',v_branch.name,'slug',v_branch.slug),
  'categories',coalesce((
   select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'items',coalesce((
    select jsonb_agg(jsonb_build_object('id',i.id,'name',i.name,'description',i.description,'price',i.price,'vegetarian',i.is_vegetarian) order by i.sort_order,i.name)
    from public.menu_items i where i.tenant_id=v_tenant.id and i.branch_id=v_branch.id and i.category_id=c.id and i.is_available=true
   ),'[]'::jsonb)) order by c.sort_order,c.name)
   from public.menu_categories c where c.tenant_id=v_tenant.id and c.branch_id=v_branch.id and c.is_active=true
  ),'[]'::jsonb)
 ) into v_result;
 return v_result;
end;
$$;
revoke all on function public.get_public_menu(text,text) from public;
grant execute on function public.get_public_menu(text,text) to anon,authenticated;

create or replace function public.place_public_order(
 p_tenant_slug text,p_branch_slug text,p_customer_name text,p_customer_phone text,p_items jsonb,p_notes text default null
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_tenant public.tenants%rowtype; v_branch public.branches%rowtype; v_order_id uuid; v_order_number bigint; v_subtotal numeric(12,2); v_item_count integer; v_line record;
begin
 if coalesce(length(trim(p_customer_name)),0)<2 or length(trim(p_customer_name))>100 then raise exception 'Enter a valid customer name.'; end if;
 if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)<1 or jsonb_array_length(p_items)>40 then raise exception 'Cart must contain between 1 and 40 items.'; end if;
 select * into v_tenant from public.tenants where slug=p_tenant_slug and is_active=true limit 1;
 if not found then raise exception 'Restaurant is not available.'; end if;
 select * into v_branch from public.branches where tenant_id=v_tenant.id and slug=p_branch_slug and is_active=true limit 1;
 if not found then raise exception 'Branch is not available.'; end if;
 if exists(select 1 from jsonb_array_elements(p_items) x where coalesce((x->>'quantity')::integer,0)<1 or (x->>'quantity')::integer>20) then raise exception 'Each item quantity must be between 1 and 20.'; end if;
 select count(*),coalesce(sum(i.price*(x->>'quantity')::integer),0) into v_item_count,v_subtotal
 from jsonb_array_elements(p_items) x join public.menu_items i on i.id=(x->>'menu_item_id')::uuid and i.tenant_id=v_tenant.id and i.branch_id=v_branch.id and i.is_available=true;
 if v_item_count<>jsonb_array_length(p_items) then raise exception 'One or more menu items are no longer available. Refresh the menu.'; end if;
 insert into public.orders(tenant_id,branch_id,channel,status,customer_name,customer_phone,subtotal,discount_amount,tax_amount,total_amount,notes)
 values(v_tenant.id,v_branch.id,'qr'::public.order_channel,'pending'::public.order_status,trim(p_customer_name),nullif(trim(coalesce(p_customer_phone,'')),''),v_subtotal,0,0,v_subtotal,nullif(trim(coalesce(p_notes,'')),''))
 returning id,order_number into v_order_id,v_order_number;
 for v_line in select i.id,i.name,i.price,(x->>'quantity')::integer as quantity from jsonb_array_elements(p_items) x
 join public.menu_items i on i.id=(x->>'menu_item_id')::uuid and i.tenant_id=v_tenant.id and i.branch_id=v_branch.id and i.is_available=true
 loop
  insert into public.order_items(tenant_id,order_id,menu_item_id,item_name,quantity,unit_price,line_total)
  values(v_tenant.id,v_order_id,v_line.id,v_line.name,v_line.quantity,v_line.price,v_line.price*v_line.quantity);
 end loop;
 return jsonb_build_object('order_id',v_order_id,'order_number',v_order_number,'total',v_subtotal,'status','pending');
end;
$$;
revoke all on function public.place_public_order(text,text,text,text,jsonb,text) from public;
grant execute on function public.place_public_order(text,text,text,text,jsonb,text) to anon,authenticated;
