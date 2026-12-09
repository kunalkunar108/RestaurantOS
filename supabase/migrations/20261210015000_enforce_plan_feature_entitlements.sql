create or replace function public.tenant_feature_enabled(p_tenant_id uuid,p_feature_key text)
returns boolean
language plpgsql
stable
security definer
set search_path=''
as $$
declare v_plan record; v_value jsonb;
begin
  select * into v_plan from public.current_tenant_plan(p_tenant_id);
  if not found then return true; end if;
  if v_plan.status in ('pending_activation','suspended','cancelled','expired') then return false; end if;
  if v_plan.status='trial' and coalesce(v_plan.ends_at,v_plan.trial_ends_at) is not null and coalesce(v_plan.ends_at,v_plan.trial_ends_at)<=now() then return false; end if;
  if v_plan.status='active' and v_plan.ends_at is not null and v_plan.ends_at<=now() then return false; end if;
  if v_plan.status='past_due' and (v_plan.grace_until is null or v_plan.grace_until<=now()) then return false; end if;
  v_value:=v_plan.features->p_feature_key;
  if v_value is null then return true; end if;
  return v_value='true'::jsonb;
end;
$$;

revoke all on function public.tenant_feature_enabled(uuid,text) from public,anon,authenticated;
grant execute on function public.tenant_feature_enabled(uuid,text) to service_role;

create or replace function public.get_public_menu(p_tenant_slug text,p_branch_slug text default null)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_tenant public.tenants%rowtype; v_branch public.branches%rowtype; v_result jsonb;
begin
 select * into v_tenant from public.tenants where slug=p_tenant_slug and is_active=true limit 1;
 if not found then return null; end if;
 if not public.tenant_feature_enabled(v_tenant.id,'qr_ordering') then return null; end if;
 select * into v_branch from public.branches where tenant_id=v_tenant.id and is_active=true and (p_branch_slug is null or slug=p_branch_slug) order by created_at limit 1;
 if not found then return null; end if;
 select jsonb_build_object(
  'tenant',jsonb_build_object('name',v_tenant.name,'kind',v_tenant.business_kind),
  'branch',jsonb_build_object('id',v_branch.id,'name',v_branch.name,'slug',v_branch.slug),
  'tables',coalesce((select jsonb_agg(jsonb_build_object('id',dt.id,'label',dt.label,'capacity',dt.capacity) order by dt.label) from public.dining_tables dt where dt.tenant_id=v_tenant.id and dt.branch_id=v_branch.id and dt.is_active=true),'[]'::jsonb),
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

create or replace function public.place_public_order(p_tenant_slug text,p_branch_slug text,p_customer_name text,p_customer_phone text,p_items jsonb,p_notes text default null,p_table_id uuid default null)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 v_tenant public.tenants%rowtype; v_branch public.branches%rowtype; v_order_id uuid; v_order_number bigint;
 v_subtotal numeric(12,2); v_item_count integer; v_line record; v_ip inet; v_phone_hash text; v_phone_normalized text; v_attempts integer;
begin
 if coalesce(length(trim(p_customer_name)),0)<2 or length(trim(p_customer_name))>100 then raise exception 'Enter a valid customer name.'; end if;
 if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)<1 or jsonb_array_length(p_items)>40 then raise exception 'Cart must contain between 1 and 40 items.'; end if;
 select * into v_tenant from public.tenants where slug=p_tenant_slug and is_active=true limit 1;
 if not found then raise exception 'Restaurant is not available.'; end if;
 if not public.tenant_feature_enabled(v_tenant.id,'qr_ordering') then raise exception 'QR ordering is not included in this workspace plan or the subscription is inactive.'; end if;
 select * into v_branch from public.branches where tenant_id=v_tenant.id and slug=p_branch_slug and is_active=true limit 1;
 if not found then raise exception 'Branch is not available.'; end if;
 if p_table_id is not null and not exists(select 1 from public.dining_tables where id=p_table_id and tenant_id=v_tenant.id and branch_id=v_branch.id and is_active=true) then raise exception 'Selected table is not available.'; end if;
 if exists(select 1 from jsonb_array_elements(p_items) x where coalesce((x->>'quantity')::integer,0)<1 or (x->>'quantity')::integer>20) then raise exception 'Each item quantity must be between 1 and 20.'; end if;
 v_phone_normalized:=regexp_replace(coalesce(p_customer_phone,''),'[^0-9]','','g');
 if length(v_phone_normalized)>=7 then v_phone_hash:=encode(public.digest(v_phone_normalized,'sha256'),'hex'); end if;
 begin v_ip:=split_part(coalesce(current_setting('request.headers',true)::json->>'x-forwarded-for',''),',',1)::inet;
 exception when others then v_ip:=null; end;
 if v_ip is not null or v_phone_hash is not null then
  perform pg_advisory_xact_lock(hashtextextended(coalesce(v_ip::text,v_phone_hash),0));
  delete from private.public_order_rate_limits where created_at<now()-interval '1 day';
  select count(*) into v_attempts from private.public_order_rate_limits where created_at>now()-interval '10 minutes' and ((v_ip is not null and client_ip=v_ip) or (v_phone_hash is not null and phone_hash=v_phone_hash));
  if v_attempts>=5 then raise exception 'Too many order attempts. Please wait a few minutes and try again.'; end if;
  insert into private.public_order_rate_limits(client_ip,phone_hash) values(v_ip,v_phone_hash);
 end if;
 select count(*),coalesce(sum(i.price*(x->>'quantity')::integer),0) into v_item_count,v_subtotal
 from jsonb_array_elements(p_items) x join public.menu_items i on i.id=(x->>'menu_item_id')::uuid and i.tenant_id=v_tenant.id and i.branch_id=v_branch.id and i.is_available=true;
 if v_item_count<>jsonb_array_length(p_items) then raise exception 'One or more menu items are no longer available. Refresh the menu.'; end if;
 insert into public.orders(tenant_id,branch_id,table_id,channel,status,customer_name,customer_phone,subtotal,discount_amount,tax_amount,total_amount,notes)
 values(v_tenant.id,v_branch.id,p_table_id,'qr'::public.order_channel,'pending'::public.order_status,trim(p_customer_name),nullif(trim(coalesce(p_customer_phone,'')),''),v_subtotal,0,0,v_subtotal,nullif(trim(coalesce(p_notes,'')),''))
 returning id,order_number into v_order_id,v_order_number;
 for v_line in select i.id,i.name,i.price,(x->>'quantity')::integer as quantity from jsonb_array_elements(p_items) x
 join public.menu_items i on i.id=(x->>'menu_item_id')::uuid and i.tenant_id=v_tenant.id and i.branch_id=v_branch.id and i.is_available=true
 loop insert into public.order_items(tenant_id,order_id,menu_item_id,item_name,quantity,unit_price,line_total)
 values(v_tenant.id,v_order_id,v_line.id,v_line.name,v_line.quantity,v_line.price,v_line.price*v_line.quantity); end loop;
 return jsonb_build_object('order_id',v_order_id,'order_number',v_order_number,'total',v_subtotal,'status','pending');
end;
$$;

create or replace function public.get_public_reservation_info(p_tenant_slug text,p_branch_slug text default null)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_tenant public.tenants%rowtype; v_branch public.branches%rowtype; v_result jsonb;
begin
 select * into v_tenant from public.tenants where slug=lower(trim(p_tenant_slug)) and is_active=true limit 1;
 if not found then return null; end if;
 if not public.tenant_feature_enabled(v_tenant.id,'reservations') then return null; end if;
 select * into v_branch from public.branches where tenant_id=v_tenant.id and is_active=true and (p_branch_slug is null or slug=lower(trim(p_branch_slug))) order by created_at limit 1;
 if not found then return null; end if;
 select jsonb_build_object(
  'tenant',jsonb_build_object('name',v_tenant.name,'kind',v_tenant.business_kind),
  'branch',jsonb_build_object('id',v_branch.id,'name',v_branch.name,'slug',v_branch.slug,'city',v_branch.city,'phone',v_branch.phone),
  'timezone',v_tenant.timezone,
  'max_party_size',coalesce((select max(capacity) from public.dining_tables where tenant_id=v_tenant.id and branch_id=v_branch.id and is_active=true),0),
  'total_capacity',coalesce((select sum(capacity) from public.dining_tables where tenant_id=v_tenant.id and branch_id=v_branch.id and is_active=true),0),
  'opening_hours',coalesce((select jsonb_agg(jsonb_build_object('day_of_week',h.day_of_week,'opens_at',to_char(h.opens_at,'HH24:MI'),'closes_at',to_char(h.closes_at,'HH24:MI'),'slot_interval_minutes',h.slot_interval_minutes,'is_closed',h.is_closed) order by h.day_of_week) from public.branch_reservation_hours h where h.branch_id=v_branch.id),'[]'::jsonb)
 ) into v_result;
 return v_result;
end;
$$;

create or replace function public.get_public_reservation_slots(p_tenant_slug text,p_branch_slug text,p_service_date date,p_party_size integer,p_duration_minutes integer default 90)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_tenant public.tenants%rowtype; v_branch public.branches%rowtype; v_hours public.branch_reservation_hours%rowtype;
 v_open timestamptz; v_close timestamptz; v_slot timestamptz; v_total_capacity integer; v_booked integer;
 v_slots jsonb:='[]'::jsonb; v_step interval;
begin
 if p_service_date is null then raise exception 'Choose a reservation date.'; end if;
 if p_party_size is null or p_party_size<1 or p_party_size>50 then raise exception 'Enter a valid guest count.'; end if;
 if p_duration_minutes not in (60,90,120,180) then raise exception 'Choose a valid booking duration.'; end if;
 select * into v_tenant from public.tenants where slug=lower(trim(p_tenant_slug)) and is_active=true limit 1;
 if not found then return '[]'::jsonb; end if;
 if not public.tenant_feature_enabled(v_tenant.id,'reservations') then return '[]'::jsonb; end if;
 if p_service_date<(now() at time zone v_tenant.timezone)::date or p_service_date>(now() at time zone v_tenant.timezone)::date+60 then raise exception 'Choose a date within the next 60 days.'; end if;
 select * into v_branch from public.branches where tenant_id=v_tenant.id and slug=lower(trim(p_branch_slug)) and is_active=true limit 1;
 if not found then return '[]'::jsonb; end if;
 select * into v_hours from public.branch_reservation_hours where branch_id=v_branch.id and day_of_week=extract(dow from p_service_date)::smallint;
 if not found or v_hours.is_closed then return '[]'::jsonb; end if;
 select coalesce(sum(capacity),0) into v_total_capacity from public.dining_tables where tenant_id=v_tenant.id and branch_id=v_branch.id and is_active=true;
 if p_party_size>v_total_capacity then return '[]'::jsonb; end if;
 v_open:=(p_service_date+v_hours.opens_at) at time zone v_tenant.timezone;
 v_close:=(p_service_date+v_hours.closes_at) at time zone v_tenant.timezone;
 v_step:=make_interval(mins=>v_hours.slot_interval_minutes);
 for v_slot in select generate_series(v_open,v_close-make_interval(mins=>p_duration_minutes),v_step) loop
  if v_slot>now()+interval '30 minutes' then
   select coalesce(sum(r.party_size),0) into v_booked from public.reservations r
   where r.tenant_id=v_tenant.id and r.branch_id=v_branch.id and r.status not in ('cancelled','completed')
    and r.reservation_at<v_slot+make_interval(mins=>p_duration_minutes)
    and r.reservation_at+make_interval(mins=>r.duration_minutes)>v_slot;
   if v_booked+p_party_size<=v_total_capacity then
    v_slots:=v_slots||jsonb_build_array(jsonb_build_object('time',to_char(v_slot at time zone v_tenant.timezone,'HH24:MI'),'starts_at',v_slot));
   end if;
  end if;
 end loop;
 return v_slots;
end;
$$;

create or replace function public.enforce_reservation_feature_entitlement()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if not public.tenant_feature_enabled(new.tenant_id,'reservations') then
  raise exception 'Reservations are not included in this workspace plan or the subscription is inactive.';
 end if;
 return new;
end;
$$;
drop trigger if exists enforce_reservation_feature_entitlement on public.reservations;
create trigger enforce_reservation_feature_entitlement before insert on public.reservations
for each row execute function public.enforce_reservation_feature_entitlement();

revoke all on function public.enforce_reservation_feature_entitlement() from public,anon,authenticated;
