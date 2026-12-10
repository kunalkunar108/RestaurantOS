create unique index if not exists payment_gateway_one_open_checkout_per_order
on public.payment_gateway_transactions(tenant_id,order_id)
where provider='razorpay' and status='created';
