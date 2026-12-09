create or replace function public.prevent_last_platform_owner_removal()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_owner_count integer;
begin
  if tg_op='DELETE' or (tg_op='UPDATE' and old.role='owner' and new.role<>'owner') then
    perform pg_advisory_xact_lock(hashtext('platform_admins_owner_guard'));
    select count(*) into v_owner_count from public.platform_admins where role='owner';
    if v_owner_count<=1 then raise exception 'The last platform owner cannot be removed or demoted. Promote another owner first.'; end if;
  end if;
  if tg_op='DELETE' then return old; end if; return new;
end;
$$;
revoke all on function public.prevent_last_platform_owner_removal() from public,anon,authenticated;
drop trigger if exists platform_admins_prevent_last_owner_removal on public.platform_admins;
create trigger platform_admins_prevent_last_owner_removal before update of role or delete on public.platform_admins for each row execute function public.prevent_last_platform_owner_removal();