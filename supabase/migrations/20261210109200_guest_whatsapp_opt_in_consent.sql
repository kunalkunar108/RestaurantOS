alter table public.orders add column if not exists customer_whatsapp_opt_in boolean not null default false;
create or replace function public.place_public_order_with_email(
 p_tenant_slug text,p_branch_slug text,p_customer_name text,p_customer_phone text,p_items jsonb,
 p_customer_email text default null,p_notes text default null,p_table_id uuid default null,p_whatsapp_opt_in boolean default false
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_result jsonb;v_order_id uuid;v_email text;
begin
 v_email:=nullif(trim(coalesce(p_customer_email,'')),'');
 if v_email is not null and (length(v_email)>254 or v_email !~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') then raise exception 'Enter a valid email address.'; end if;
 v_result:=public.place_public_order(p_tenant_slug,p_branch_slug,p_customer_name,p_customer_phone,p_items,p_notes,p_table_id);
 v_order_id:=(v_result->>'order_id')::uuid;
 update public.orders set customer_email=v_email,customer_whatsapp_opt_in=(coalesce(p_whatsapp_opt_in,false) and nullif(trim(coalesce(p_customer_phone,'')),'') is not null) where id=v_order_id;
 update public.order_notification_outbox set payload=payload||jsonb_build_object('guest_email',v_email,'whatsapp_opt_in',(coalesce(p_whatsapp_opt_in,false) and nullif(trim(coalesce((select customer_phone from public.orders where id=v_order_id),'')),'') is not null)) where order_id=v_order_id;
 return v_result;
end;
$$;
revoke all on function public.place_public_order_with_email(text,text,text,text,jsonb,text,text,uuid) from public;
revoke all on function public.place_public_order_with_email(text,text,text,text,jsonb,text,text,uuid,boolean) from public;
grant execute on function public.place_public_order_with_email(text,text,text,text,jsonb,text,text,uuid,boolean) to anon,authenticated;
