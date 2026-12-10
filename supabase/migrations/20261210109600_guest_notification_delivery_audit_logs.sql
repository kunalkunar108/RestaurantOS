create or replace function public.finish_order_notification_job(p_job_id uuid,p_status text,p_error text default null,p_provider_reference text default null)
returns void language plpgsql security definer set search_path=''
as $$
declare v_job public.order_notification_outbox%rowtype;v_recipient text;v_log_status text;
begin
 if p_status not in ('sent','failed','skipped') then raise exception 'Invalid delivery status.'; end if;
 select * into v_job from public.order_notification_outbox where id=p_job_id for update;
 if not found then raise exception 'Notification job not found.'; end if;
 if v_job.delivery_status<>'processing' then raise exception 'Notification job is not processing.'; end if;
 if v_job.channel='email' then
  v_recipient:=coalesce(left(split_part(coalesce(v_job.payload->>'guest_email',''), '@',1),1),'')||'***@'||split_part(coalesce(v_job.payload->>'guest_email',''),'@',2);
 else
  v_recipient:='***'||right(regexp_replace(coalesce(v_job.payload->>'guest_phone',''),'[^0-9]','','g'),4);
 end if;
 update public.order_notification_outbox set
  delivery_status=case when p_status='failed' and v_job.attempts>=5 then 'failed' else p_status end,
  available_at=case when p_status='failed' and v_job.attempts<5 then now()+make_interval(secs=>least(21600,30*power(2,greatest(v_job.attempts-1,0))::integer)) else available_at end,
  locked_at=null,sent_at=case when p_status='sent' then now() else sent_at end,
  last_error=left(p_error,500),provider_reference=left(p_provider_reference,200)
 where id=p_job_id;
 insert into public.integration_delivery_logs(tenant_id,channel,event_type,recipient_masked,provider,status,provider_reference,error_code)
 values(v_job.tenant_id,v_job.channel,v_job.event_type,v_recipient,
  case when v_job.channel='email' then 'brevo' else 'meta_cloud' end,
  p_status,p_provider_reference,left(p_error,120));
end;
$$;
revoke all on function public.finish_order_notification_job(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.finish_order_notification_job(uuid,text,text,text) to service_role;
