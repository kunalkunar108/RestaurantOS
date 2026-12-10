create unique index if not exists payments_razorpay_reference_unique
on public.payments(tenant_id,reference)
where method='razorpay' and reference is not null;
