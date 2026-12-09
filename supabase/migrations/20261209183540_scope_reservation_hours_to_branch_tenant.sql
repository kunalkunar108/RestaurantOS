-- Ensure reservation-hours records cannot reference another tenant's branch.
create unique index if not exists branches_tenant_id_id_unique_idx on public.branches(tenant_id,id);
do $$
begin
 if not exists(select 1 from pg_constraint where conname='branch_reservation_hours_tenant_branch_fk') then
  alter table public.branch_reservation_hours add constraint branch_reservation_hours_tenant_branch_fk
   foreign key(tenant_id,branch_id) references public.branches(tenant_id,id) on delete cascade;
 end if;
end $$;
