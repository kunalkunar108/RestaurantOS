alter table public.reservations add column if not exists whatsapp_opt_in boolean not null default false;
create or replace function public.create_public_reservation_with_consent(
 p_tenant_slug text,p_branch_slug text,p_customer_name text,p_customer_phone text,p_party_size integer,
 p_reservation_at timestamptz,p_duration_minutes integer default 90,p_notes text default null,p_whatsapp_opt_in boolean default false
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_result jsonb;v_reservation_id uuid;v_phone text;
begin
 v_result:=public.create_public_reservation(p_tenant_slug,p_branch_slug,p_customer_name,p_customer_phone,p_party_size,p_reservation_at,p_duration_minutes,p_notes);
 v_reservation_id:=(v_result->>'reservation_id')::uuid;
 v_phone:=(select customer_phone from public.reservations where id=v_reservation_id);
 update public.reservations set whatsapp_opt_in=(coalesce(p_whatsapp_opt_in,false) and nullif(trim(coalesce(v_phone,'')),'') is not null) where id=v_reservation_id;
 update public.reservation_notification_outbox set payload=payload||jsonb_build_object('whatsapp_opt_in',(coalesce(p_whatsapp_opt_in,false) and nullif(trim(coalesce(v_phone,'')),'') is not null)) where reservation_id=v_reservation_id;
 return v_result;
end;
$$;
revoke all on function public.create_public_reservation_with_consent(text,text,text,text,integer,timestamptz,integer,text,boolean) from public;
grant execute on function public.create_public_reservation_with_consent(text,text,text,text,integer,timestamptz,integer,text,boolean) to anon,authenticated;
