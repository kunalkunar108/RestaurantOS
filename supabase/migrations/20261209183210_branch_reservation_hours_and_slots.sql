-- Branch-specific weekly opening hours and public availability slots.
create table if not exists public.branch_reservation_hours (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 branch_id uuid not null references public.branches(id) on delete cascade,
 day_of_week smallint not null check(day_of_week between 0 and 6),
 opens_at time not null default '10:00',
 closes_at time not null default '22:00',
 slot_interval_minutes integer not null default 30 check(slot_interval_minutes in (15,30,60)),
 is_closed boolean not null default true,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(branch_id,day_of_week),
 check(closes_at>opens_at)
);
alter table public.branch_reservation_hours enable row level security;
drop policy if exists "members read reservation hours" on public.branch_reservation_hours;
drop policy if exists "managers manage reservation hours" on public.branch_reservation_hours;
create policy "members read reservation hours" on public.branch_reservation_hours for select to authenticated
 using(exists(select 1 from public.tenant_memberships m where m.tenant_id=branch_reservation_hours.tenant_id and m.user_id=(select auth.uid()) and m.is_active));
create policy "managers manage reservation hours" on public.branch_reservation_hours for all to authenticated
 using(exists(select 1 from public.tenant_memberships m where m.tenant_id=branch_reservation_hours.tenant_id and m.user_id=(select auth.uid()) and m.is_active and m.role in ('owner','manager')))
 with check(exists(select 1 from public.tenant_memberships m where m.tenant_id=branch_reservation_hours.tenant_id and m.user_id=(select auth.uid()) and m.is_active and m.role in ('owner','manager')));
revoke all on public.branch_reservation_hours from anon,public;
grant select,insert,update,delete on public.branch_reservation_hours to authenticated;
insert into public.branch_reservation_hours(tenant_id,branch_id,day_of_week)
select b.tenant_id,b.id,d.day_of_week from public.branches b cross join generate_series(0,6) d(day_of_week)
on conflict(branch_id,day_of_week) do nothing;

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
  'timezone',v_tenant.timezone,
  'max_party_size',coalesce((select max(capacity) from public.dining_tables where tenant_id=v_tenant.id and branch_id=v_branch.id and is_active=true),0),
  'total_capacity',coalesce((select sum(capacity) from public.dining_tables where tenant_id=v_tenant.id and branch_id=v_branch.id and is_active=true),0),
  'opening_hours',coalesce((select jsonb_agg(jsonb_build_object('day_of_week',h.day_of_week,'opens_at',to_char(h.opens_at,'HH24:MI'),'closes_at',to_char(h.closes_at,'HH24:MI'),'slot_interval_minutes',h.slot_interval_minutes,'is_closed',h.is_closed) order by h.day_of_week) from public.branch_reservation_hours h where h.branch_id=v_branch.id),'[]'::jsonb)
 ) into v_result;
 return v_result;
end;
$$;
revoke all on function public.get_public_reservation_info(text,text) from public;
grant execute on function public.get_public_reservation_info(text,text) to anon,authenticated;

create or replace function public.get_public_reservation_slots(
 p_tenant_slug text,p_branch_slug text,p_service_date date,p_party_size integer,p_duration_minutes integer default 90
) returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_tenant public.tenants%rowtype; v_branch public.branches%rowtype; v_hours public.branch_reservation_hours%rowtype;
 v_open timestamptz; v_close timestamptz; v_slot timestamptz; v_total_capacity integer; v_booked integer;
 v_slots jsonb:='[]'::jsonb; v_step interval;
begin
 if p_service_date is null or p_service_date<(now() at time zone 'Asia/Kolkata')::date or p_service_date>(now() at time zone 'Asia/Kolkata')::date+60 then raise exception 'Choose a date within the next 60 days.'; end if;
 if p_party_size is null or p_party_size<1 or p_party_size>50 then raise exception 'Enter a valid guest count.'; end if;
 if p_duration_minutes not in (60,90,120,180) then raise exception 'Choose a valid booking duration.'; end if;
 select * into v_tenant from public.tenants where slug=lower(trim(p_tenant_slug)) and is_active=true limit 1;
 if not found then return '[]'::jsonb; end if;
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
revoke all on function public.get_public_reservation_slots(text,text,date,integer,integer) from public;
grant execute on function public.get_public_reservation_slots(text,text,date,integer,integer) to anon,authenticated;

create or replace function public.validate_public_reservation_hours()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_hours public.branch_reservation_hours%rowtype; v_tz text; v_local timestamp; v_end time;
begin
 if new.created_by is not null then return new; end if;
 select t.timezone into v_tz from public.tenants t where t.id=new.tenant_id;
 select * into v_hours from public.branch_reservation_hours where branch_id=new.branch_id and day_of_week=extract(dow from (new.reservation_at at time zone v_tz))::smallint;
 if not found or v_hours.is_closed then raise exception 'This branch is closed for reservations on the selected day.'; end if;
 v_local:=new.reservation_at at time zone v_tz;
 v_end:=v_local::time+make_interval(mins=>new.duration_minutes);
 if v_local::time<v_hours.opens_at or v_end>v_hours.closes_at then raise exception 'The selected time is outside this branch''s reservation hours.'; end if;
 if mod((extract(epoch from (v_local::time-v_hours.opens_at))/60)::integer,v_hours.slot_interval_minutes)<>0 then raise exception 'Choose one of the available reservation time slots.'; end if;
 return new;
end;
$$;
drop trigger if exists validate_public_reservation_hours on public.reservations;
create trigger validate_public_reservation_hours before insert on public.reservations for each row execute function public.validate_public_reservation_hours();
revoke all on function public.validate_public_reservation_hours() from public,anon,authenticated;
grant execute on function public.validate_public_reservation_hours() to service_role;
