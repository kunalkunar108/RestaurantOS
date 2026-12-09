# Payment, email and WhatsApp integration readiness

No provider accounts or credentials are assumed. This phase prepares configuration only; it does not send messages or collect payments.

## Planned providers
- Payments: Razorpay (hosted checkout, signature verification, webhook reconciliation).
- Email: Brevo transactional email API.
- WhatsApp: Meta WhatsApp Cloud API with approved templates and status callbacks.

## Secret environment variables
Add these only in Vercel Project Settings → Environment Variables when accounts exist:
- Razorpay: RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET
- Brevo: BREVO_API_KEY, BREVO_SENDER_EMAIL
- Meta: META_WHATSAPP_TOKEN, META_PHONE_NUMBER_ID, META_WABA_ID, META_VERIFY_TOKEN, META_APP_SECRET

Never use NEXT_PUBLIC_ for secrets. Never commit credentials or store them in tenant settings.

## Current boundary
- /integrations is intended as the tenant-owner/manager configuration screen.
- /api/integrations/status reports only whether required variables exist; it never returns secret values.
- Channel switches default off and must remain off until the provider is configured and verified.
- Existing manual cash/UPI/card payment recording remains unchanged.
- Actual checkout, delivery, signature verification, retries and webhook reconciliation are not active yet.
- Presence of environment variables is not proof of working integration. A sandbox transaction/message and webhook verification are required before launch.
