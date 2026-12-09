-- Seed a closed weekly reservation schedule whenever a new branch is created.
create or replace function public.seed_branch_reservation_hours()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 insert into public.branch_reservation_hours(tenant_id,branch_id,day_of_week)
 select new.tenant_id,new.id,d from generate_series(0,6) d
 on conflict(branch_id,day_of_week) do nothing;
 return new;
end;
$$;
drop trigger if exists seed_branch_reservation_hours on public.branches;
create trigger seed_branch_reservation_hours after insert on public.branches for each row execute function public.seed_branch_reservation_hours();
revoke all on function public.seed_branch_reservation_hours() from public,anon,authenticated;
grant execute on function public.seed_branch_reservation_hours() to service_role;
