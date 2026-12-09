-- Public reservation requests with server-side capacity checks and rate limiting.
create table if not exists private.public_reservation_rate_limits (
  id bigserial primary key, client_ip inet, phone_hash text not null, created_at timestamptz not null default now()
);
create index if not exists public_reservation_rate_limits_ip_time_idx on private.public_reservation_rate_limits(client_ip,created_at desc);
create index if not exists public_reservation_rate_limits_phone_time_idx on private.public_reservation_rate_limits(phone_hash,created_at desc);
revoke all on private.public_reservation_rate_limits from public,anon,authenticated;
create index if not exists reservations_public_capacity_lookup_idx on public.reservations(tenant_id,branch_id,reservation_at) where status not in ('cancelled','completed');

create or replace function public.get_public_reservation_info(p_tenant_slug text,p_branch_slug text default null)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_tenant public.tenants%rowtype; v_branch public.branches%rowtype; v_result jsonb;
begin
 select * into v_tenant from public.tenants where slug=lower(trim(p_tenant_slug)) and is_active=true limit 1;
 if not found then return null; end if;
 select * into v_branch from public.branches where tenant_id=v_tenant.id and is_active=true and (p_branch_slug is null or slug=lower(trim(p_branch_slug))) order by created_at limit 1;
 if not found then return null; end if;
 select jsonb_build_object(
  'tenant',jsonb_build_object('name',v_tenant.name,'kind',v_tenant.business_kind),
  'branch',jsonb_build_object('id',v_branch.id,'name',v_branch.name,'slug',v_branch.slug,'city',v_branch.city,'phone',v_branch.phone),
  'max_party_size',coalesce((select max(capacity) from public.dining_tables where tenant_id=v_tenant.id and branch_id=v_branch.id and is_active=true),0),
  'total_capacity',coalesce((select sum(capacity) from public.dining_tables where tenant_id=v_tenant.id and branch_id=v_branch.id and is_active=true),0)
 ) into v_result;
 return v_result;
end;
$$;
revoke all on function public.get_public_reservation_info(text,text) from public;
grant execute on function public.get_public_reservation_info(text,text) to anon,authenticated;

create or replace function public.create_public_reservation(
 p_tenant_slug text,p_branch_slug text,p_customer_name text,p_customer_phone text,
 p_party_size integer,p_reservation_at timestamptz,p_duration_minutes integer default 90,p_notes text default null
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_tenant public.tenants%rowtype; v_branch public.branches%rowtype; v_reservation_id uuid;
 v_total_capacity integer; v_booked_capacity integer; v_ip inet; v_phone_hash text; v_headers jsonb;
begin
 if coalesce(length(trim(p_customer_name)),0)<2 or length(trim(p_customer_name))>100 then raise exception 'Enter a valid name (2–100 characters).'; end if;
 if length(regexp_replace(coalesce(p_customer_phone,''),'[^0-9]','','g')) not between 8 and 15 then raise exception 'Enter a valid phone number.'; end if;
 if p_party_size is null or p_party_size<1 or p_party_size>50 then raise exception 'Guest count must be between 1 and 50.'; end if;
 if p_duration_minutes not in (60,90,120,180) then raise exception 'Choose a valid booking duration.'; end if;
 if p_reservation_at is null or p_reservation_at<now()+interval '30 minutes' or p_reservation_at>now()+interval '60 days' then raise exception 'Choose a booking time at least 30 minutes from now and within the next 60 days.'; end if;
 select * into v_tenant from public.tenants where slug=lower(trim(p_tenant_slug)) and is_active=true limit 1;
 if not found then raise exception 'Restaurant is not available.'; end if;
 select * into v_branch from public.branches where tenant_id=v_tenant.id and slug=lower(trim(p_branch_slug)) and is_active=true limit 1;
 if not found then raise exception 'Branch is not available.'; end if;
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
