alter table public.reservations drop constraint if exists reservations_table_tenant_fk;
alter table public.reservations add constraint reservations_table_tenant_fk
foreign key(table_id,tenant_id) references public.dining_tables(id,tenant_id) on delete set null (table_id);
