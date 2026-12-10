-- Serialize public reservation rate limits by both phone and IP identities.
-- This prevents parallel requests from racing past the per-phone and per-network quotas.
create or replace function public.create_public_reservation(
 p_tenant_slug text,p_branch_slug text,p_customer_name text,p_customer_phone text,
 p_party_size integer,p_reservation_at timestamptz,p_duration_minutes integer default 90,p_notes text default null
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_tenant public.tenants%rowtype; v_branch public.branches%rowtype; v_hours public.branch_reservation_hours%rowtype; v_reservation_id uuid;
 v_total_capacity integer; v_booked_capacity integer; v_ip inet; v_phone_hash text; v_headers jsonb;
 v_local_start time; v_local_end time; v_local_date date; v_slot_offset integer; v_timezone text;
begin
 if coalesce(length(trim(p_customer_name)),0)<2 or length(trim(p_customer_name))>100 then raise exception 'Enter a valid name (2–100 characters).'; end if;
 if length(regexp_replace(coalesce(p_customer_phone,''),'[^0-9]','','g')) not between 8 and 15 then raise exception 'Enter a valid phone number.'; end if;
 if p_party_size is null or p_party_size<1 or p_party_size>50 then raise exception 'Guest count must be between 1 and 50.'; end if;
 if p_duration_minutes not in (60,90,120,180) then raise exception 'Choose a valid booking duration.'; end if;
 if p_reservation_at is null or p_reservation_at<now()+interval '30 minutes' or p_reservation_at>now()+interval '60 days' then raise exception 'Choose a booking time at least 30 minutes from now and within the next 60 days.'; end if;
 select * into v_tenant from public.tenants where slug=lower(trim(p_tenant_slug)) and is_active=true limit 1;
 if not found then raise exception 'Restaurant is not available.'; end if;
 if not public.tenant_feature_enabled(v_tenant.id,'reservations') then raise exception 'Reservations are not included in this workspace plan or the subscription is inactive.'; end if;
 select * into v_branch from public.branches where tenant_id=v_tenant.id and slug=lower(trim(p_branch_slug)) and is_active=true limit 1;
 if not found then raise exception 'Branch is not available.'; end if;
 v_timezone:=coalesce(v_tenant.timezone,'Asia/Kolkata');
 v_local_date:=(p_reservation_at at time zone v_timezone)::date;
 v_local_start:=(p_reservation_at at time zone v_timezone)::time;
 v_local_end:=((p_reservation_at+make_interval(mins=>p_duration_minutes)) at time zone v_timezone)::time;
 select * into v_hours from public.branch_reservation_hours
 where tenant_id=v_tenant.id and branch_id=v_branch.id
 and day_of_week=extract(dow from v_local_date)::smallint;
 if not found or v_hours.is_closed then raise exception 'This branch is not accepting reservations on the selected day.'; end if;
 if v_local_start<v_hours.opens_at or v_local_end>v_hours.closes_at or v_local_end<=v_local_start then
  raise exception 'Choose a time that fits within this branch reservation hours.';
 end if;
 v_slot_offset:=floor(extract(epoch from (v_local_start-v_hours.opens_at))/60)::integer;
 if v_hours.slot_interval_minutes is null or v_hours.slot_interval_minutes<1 or mod(v_slot_offset,v_hours.slot_interval_minutes)<>0 then
  raise exception 'Choose one of the available reservation time slots.';
 end if;
 select coalesce(sum(capacity),0) into v_total_capacity from public.dining_tables where tenant_id=v_tenant.id and branch_id=v_branch.id and is_active=true;
 if v_total_capacity=0 then raise exception 'This branch is not accepting online reservations yet.'; end if;
 if p_party_size>v_total_capacity then raise exception 'Guest count exceeds this branch''s current seating capacity.'; end if;
 perform pg_advisory_xact_lock(hashtextextended(v_tenant.id::text||':'||v_branch.id::text,0));
 select coalesce(sum(r.party_size),0) into v_booked_capacity from public.reservations r
 where r.tenant_id=v_tenant.id and r.branch_id=v_branch.id and r.status not in ('cancelled','completed')
 and r.reservation_at<p_reservation_at+make_interval(mins=>p_duration_minutes)
 and r.reservation_at+make_interval(mins=>r.duration_minutes)>p_reservation_at;
 if v_booked_capacity+p_party_size>v_total_capacity then raise exception 'This time is currently full. Please choose another time.'; end if;
 v_headers:=nullif(current_setting('request.headers',true),'')::jsonb;
 begin
  v_ip:=coalesce(nullif(v_headers->>'cf-connecting-ip','')::inet,nullif(v_headers->>'x-real-ip','')::inet,nullif(split_part(coalesce(v_headers->>'x-forwarded-for',''),',',1),'')::inet);
 exception when others then v_ip:=null; end;
 v_phone_hash:=md5(regexp_replace(p_customer_phone,'[^0-9]','','g'));
 perform pg_advisory_xact_lock(hashtextextended('reservation-phone:'||v_phone_hash,0));
 if v_ip is not null then perform pg_advisory_xact_lock(hashtextextended('reservation-ip:'||v_ip::text,0)); end if;
 if exists(select 1 from private.public_reservation_rate_limits where phone_hash=v_phone_hash and created_at>now()-interval '24 hours' group by phone_hash having count(*)>=3) then raise exception 'Too many booking requests for this phone number. Try again later.'; end if;
 if v_ip is not null and exists(select 1 from private.public_reservation_rate_limits where client_ip=v_ip and created_at>now()-interval '24 hours' group by client_ip having count(*)>=12) then raise exception 'Too many booking requests from this network. Try again later.'; end if;
 insert into private.public_reservation_rate_limits(client_ip,phone_hash) values(v_ip,v_phone_hash);
 insert into public.reservations(tenant_id,branch_id,table_id,customer_name,customer_phone,party_size,reservation_at,duration_minutes,status,notes,created_by)
 values(v_tenant.id,v_branch.id,null,trim(p_customer_name),regexp_replace(trim(p_customer_phone),'\s+','','g'),p_party_size,p_reservation_at,p_duration_minutes,'pending',nullif(trim(coalesce(p_notes,'')),''),null)
 returning id into v_reservation_id;
 return jsonb_build_object('reservation_id',v_reservation_id,'status','pending','message','Booking request received. The restaurant will confirm it shortly.');
end;
$$;
revoke all on function public.create_public_reservation(text,text,text,text,integer,timestamptz,integer,text) from public;
grant execute on function public.create_public_reservation(text,text,text,text,integer,timestamptz,integer,text) to anon,authenticated;