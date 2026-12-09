create table if not exists public.platform_audit_logs (
  id uuid primary key default gen_random_uuid(), tenant_id uuid references public.tenants(id) on delete set null,
  actor_id uuid references auth.users(id) on delete set null, action text not null, entity_type text not null,
  entity_id text, before_data jsonb, after_data jsonb, metadata jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create index if not exists platform_audit_logs_created_idx on public.platform_audit_logs(created_at desc);
create index if not exists platform_audit_logs_tenant_created_idx on public.platform_audit_logs(tenant_id,created_at desc);
create index if not exists platform_audit_logs_actor_created_idx on public.platform_audit_logs(actor_id,created_at desc);
alter table public.platform_audit_logs enable row level security;
revoke all on public.platform_audit_logs from public,anon,authenticated;
grant select on public.platform_audit_logs to authenticated;
grant all on public.platform_audit_logs to service_role;
drop policy if exists platform_audit_logs_admin_read on public.platform_audit_logs;
create policy platform_audit_logs_admin_read on public.platform_audit_logs for select to authenticated using(public.is_platform_admin());
drop policy if exists platform_admins_owner_insert on public.platform_admins;
create policy platform_admins_owner_insert on public.platform_admins for insert to authenticated with check(public.is_platform_owner());
drop policy if exists platform_admins_owner_update on public.platform_admins;
create policy platform_admins_owner_update on public.platform_admins for update to authenticated using(public.is_platform_owner()) with check(public.is_platform_owner());
drop policy if exists platform_admins_owner_delete on public.platform_admins;
create policy platform_admins_owner_delete on public.platform_admins for delete to authenticated using(public.is_platform_owner());
grant insert,update,delete on public.platform_admins to authenticated;
create or replace function public.write_platform_audit_log()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_before jsonb; v_after jsonb; v_tenant_id uuid; v_entity_id text; v_action text;
begin
  v_action:=lower(tg_op);
  if tg_op in ('UPDATE','DELETE') then v_before:=to_jsonb(old); end if;
  if tg_op in ('INSERT','UPDATE') then v_after:=to_jsonb(new); end if;
  if tg_table_name='tenants' then
    v_tenant_id:=coalesce(new.id,old.id); v_entity_id:=v_tenant_id::text;
    if tg_op='UPDATE' and old.is_active is not distinct from new.is_active then return new; end if;
    if v_before is not null then v_before:=jsonb_build_object('id',old.id,'name',old.name,'slug',old.slug,'is_active',old.is_active); end if;
    if v_after is not null then v_after:=jsonb_build_object('id',new.id,'name',new.name,'slug',new.slug,'is_active',new.is_active); end if;
    v_action:=case when tg_op='UPDATE' and old.is_active is distinct from new.is_active then case when new.is_active then 'workspace_reactivated' else 'workspace_suspended' end else 'workspace_'||v_action end;
  elsif tg_table_name='tenant_subscriptions' then
    v_tenant_id:=coalesce(new.tenant_id,old.tenant_id); v_entity_id:=coalesce(new.id,old.id)::text;
    if v_before is not null then v_before:=v_before-'notes'; end if; if v_after is not null then v_after:=v_after-'notes'; end if;
  elsif tg_table_name='subscription_payments' then
    v_tenant_id:=coalesce(new.tenant_id,old.tenant_id); v_entity_id:=coalesce(new.id,old.id)::text;
    if v_before is not null then v_before:=v_before-'notes'; end if; if v_after is not null then v_after:=v_after-'notes'; end if;
  elsif tg_table_name='subscription_plans' then
    v_entity_id:=coalesce(new.id,old.id)::text;
    v_before:=case when v_before is null then null else v_before-'created_at'-'updated_at' end;
    v_after:=case when v_after is null then null else v_after-'created_at'-'updated_at' end;
  elsif tg_table_name='platform_admins' then
    v_entity_id:=coalesce(new.user_id,old.user_id)::text;
    v_before:=case when v_before is null then null else jsonb_build_object('user_id',old.user_id,'role',old.role) end;
    v_after:=case when v_after is null then null else jsonb_build_object('user_id',new.user_id,'role',new.role) end;
  end if;
  insert into public.platform_audit_logs(tenant_id,actor_id,action,entity_type,entity_id,before_data,after_data)
  values(v_tenant_id,(select auth.uid()),v_action,tg_table_name,v_entity_id,v_before,v_after);
  if tg_op='DELETE' then return old; end if; return new;
end;
$$;
revoke all on function public.write_platform_audit_log() from public,anon,authenticated;
drop trigger if exists audit_platform_admins on public.platform_admins;
create trigger audit_platform_admins after insert or update or delete on public.platform_admins for each row execute function public.write_platform_audit_log();
drop trigger if exists audit_subscription_plans on public.subscription_plans;
create trigger audit_subscription_plans after insert or update or delete on public.subscription_plans for each row execute function public.write_platform_audit_log();
drop trigger if exists audit_tenant_subscriptions on public.tenant_subscriptions;
create trigger audit_tenant_subscriptions after insert or update or delete on public.tenant_subscriptions for each row execute function public.write_platform_audit_log();
drop trigger if exists audit_subscription_payments on public.subscription_payments;
create trigger audit_subscription_payments after insert or update or delete on public.subscription_payments for each row execute function public.write_platform_audit_log();
drop trigger if exists audit_tenant_workspace_status on public.tenants;
create trigger audit_tenant_workspace_status after update of is_active on public.tenants for each row execute function public.write_platform_audit_log();