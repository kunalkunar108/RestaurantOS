# Reservation notification delivery worker

## What is implemented
- A server-only worker at `POST /api/notifications/process`, protected by a bearer secret.
- Atomic queue claiming through Postgres `FOR UPDATE SKIP LOCKED`; stale processing locks can be recovered after ten minutes.
- Per-workspace WhatsApp enablement, Meta WhatsApp Cloud API template delivery, provider message reference capture, masked recipient logging, and bounded exponential retries (up to six attempts).
- Disabled or unconfigured WhatsApp delivery is marked skipped; provider failures are recorded and retried.
- The worker processes up to 20 jobs per request. Invoke it from a trusted scheduler using `Authorization: Bearer <NOTIFICATION_WORKER_SECRET>`.

## Required server environment
- `NEXT_PUBLIC_SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY` (server-only; never expose as NEXT_PUBLIC)
- `NOTIFICATION_WORKER_SECRET`
- `META_WHATSAPP_TOKEN`
- `META_PHONE_NUMBER_ID`
- `META_GRAPH_API_VERSION` (set to a currently supported Graph API version)
- `META_WHATSAPP_TEMPLATE_NAME` (an approved Meta template matching the five body parameters)
- Optional `META_WHATSAPP_TEMPLATE_LANGUAGE` (defaults to `en`)

The existing integration settings must have WhatsApp enabled for a tenant. Provider credentials are global platform environment variables; tenant rows contain preferences only.

## Important limitations
- No customer email address exists on the current reservation record, so reservation email delivery is not attempted. Brevo remains unconnected and is not falsely reported as operational.
- Meta template approval and exact template parameter configuration are external prerequisites.
- This endpoint does not run itself. Configure a trusted external scheduler or Vercel Cron after deployment; protect the endpoint secret and do not expose it to browsers.
- The worker does not send messages until credentials are present, the tenant enables WhatsApp, and an approved template is configured.
- Delivery logs record provider acceptance, not end-user read receipts or guaranteed delivery.
- This is a reservation notification worker only; order lifecycle notifications are not included yet.

## Operational security
- Service-role credentials are used only in the server route.
- Queue table remains inaccessible to tenant clients.
- The worker endpoint requires a constant-time-unaware bearer comparison; use a long random secret and rotate it if exposed.
