create index if not exists branch_reservation_hours_tenant_branch_idx on public.branch_reservation_hours(tenant_id,branch_id);
create index if not exists integration_delivery_logs_tenant_idx on public.integration_delivery_logs(tenant_id);
create index if not exists reservation_notification_outbox_branch_idx on public.reservation_notification_outbox(branch_id);
create index if not exists subscription_payments_recorded_by_idx on public.subscription_payments(recorded_by);
create index if not exists subscription_payments_subscription_tenant_idx on public.subscription_payments(subscription_id,tenant_id);
create index if not exists tenant_subscriptions_created_by_idx on public.tenant_subscriptions(created_by);
create index if not exists tenant_subscriptions_updated_by_idx on public.tenant_subscriptions(updated_by);
create index if not exists tenant_subscriptions_plan_id_idx on public.tenant_subscriptions(plan_id);
