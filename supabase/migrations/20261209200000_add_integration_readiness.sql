-- Provider-neutral integration configuration. Never store provider secrets in tenant rows.
CREATE TABLE IF NOT EXISTS public.tenant_integrations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 tenant_id uuid NOT NULL UNIQUE REFERENCES public.tenants(id) ON DELETE CASCADE,
 payment_provider text NOT NULL DEFAULT 'razorpay' CHECK (payment_provider IN ('razorpay','manual')),
 email_provider text NOT NULL DEFAULT 'brevo' CHECK (email_provider IN ('brevo','none')),
 whatsapp_provider text NOT NULL DEFAULT 'meta_cloud' CHECK (whatsapp_provider IN ('meta_cloud','none')),
 email_sender_name text, email_sender_address text, whatsapp_display_number text,
 payments_enabled boolean NOT NULL DEFAULT false, email_enabled boolean NOT NULL DEFAULT false, whatsapp_enabled boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.tenant_integrations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant owners and managers read integration config" ON public.tenant_integrations FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.tenant_memberships m WHERE m.tenant_id=tenant_integrations.tenant_id AND m.user_id=(SELECT auth.uid()) AND m.is_active AND m.role IN ('owner','manager')));
CREATE POLICY "tenant owners and managers insert integration config" ON public.tenant_integrations FOR INSERT TO authenticated WITH CHECK (EXISTS (SELECT 1 FROM public.tenant_memberships m WHERE m.tenant_id=tenant_integrations.tenant_id AND m.user_id=(SELECT auth.uid()) AND m.is_active AND m.role IN ('owner','manager')));
CREATE POLICY "tenant owners and managers update integration config" ON public.tenant_integrations FOR UPDATE TO authenticated USING (EXISTS (SELECT 1 FROM public.tenant_memberships m WHERE m.tenant_id=tenant_integrations.tenant_id AND m.user_id=(SELECT auth.uid()) AND m.is_active AND m.role IN ('owner','manager'))) WITH CHECK (EXISTS (SELECT 1 FROM public.tenant_memberships m WHERE m.tenant_id=tenant_integrations.tenant_id AND m.user_id=(SELECT auth.uid()) AND m.is_active AND m.role IN ('owner','manager')));
REVOKE ALL ON public.tenant_integrations FROM anon;
GRANT SELECT, INSERT, UPDATE ON public.tenant_integrations TO authenticated;
CREATE TABLE IF NOT EXISTS public.integration_delivery_logs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
 channel text NOT NULL CHECK (channel IN ('payment','email','whatsapp')), event_type text NOT NULL, recipient_masked text,
 provider text NOT NULL, status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sent','delivered','failed','skipped')),
 provider_reference text, error_code text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.integration_delivery_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owners and managers read integration delivery logs" ON public.integration_delivery_logs FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.tenant_memberships m WHERE m.tenant_id=integration_delivery_logs.tenant_id AND m.user_id=(SELECT auth.uid()) AND m.is_active AND m.role IN ('owner','manager')));
REVOKE ALL ON public.integration_delivery_logs FROM anon, authenticated;
GRANT SELECT ON public.integration_delivery_logs TO authenticated;
