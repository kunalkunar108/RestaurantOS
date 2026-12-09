create or replace function public.prevent_reservation_table_overlap()
returns trigger language plpgsql set search_path=''
as $$
declare v_table public.dining_tables%rowtype;
begin
 if new.table_id is null then return new; end if;
 perform pg_advisory_xact_lock(hashtextextended(new.table_id::text,0));
 select * into v_table from public.dining_tables
 where id=new.table_id and tenant_id=new.tenant_id and branch_id=new.branch_id and is_active=true;
 if not found then raise exception 'Selected table is not active in this branch.'; end if;
 if v_table.capacity < new.party_size then raise exception 'Selected table does not have enough seats.'; end if;
 if exists(
  select 1 from public.reservations r
  where r.tenant_id=new.tenant_id and r.table_id=new.table_id and r.id<>new.id
   and r.status not in ('cancelled','completed')
   and r.reservation_at < new.reservation_at + make_interval(mins=>new.duration_minutes)
   and r.reservation_at + make_interval(mins=>r.duration_minutes) > new.reservation_at
 ) then raise exception 'This table is already reserved for an overlapping time.'; end if;
 return new;
end;
$$;
drop trigger if exists reservations_prevent_table_overlap on public.reservations;
create trigger reservations_prevent_table_overlap
before insert or update of table_id,reservation_at,duration_minutes,party_size,status,branch_id
on public.reservations for each row execute function public.prevent_reservation_table_overlap();
