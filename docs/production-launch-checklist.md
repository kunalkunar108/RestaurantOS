# RestaurantOS production launch checklist

This checklist separates code readiness from external credentials and operational acceptance. Do not advertise the product as production-ready until every required item is complete.

## Built in the repository and Supabase

- Multi-tenant workspace, branch, menu, order, kitchen, customer, reservation, inventory, billing, expense and report workflows.
- Public QR menu/order and reservation booking endpoints with server-side validation and rate limiting.
- Role-based tenant access and row-level security on every public table.
- Subscription plans, manual subscription payment ledger, trial/active/past-due/suspended/expired lifecycle, usage snapshots and platform audit history.
- Database-level plan feature enforcement and concurrency-safe limits for branches, staff, menu items, monthly orders, active tables and monthly reservations.
- Read-only enforcement for direct authenticated writes when a workspace subscription is missing, pending, suspended, cancelled or expired.
- Subscription reminder outbox, retry queue and Brevo worker.
- Reservation notification outbox and Meta WhatsApp worker using tenant-encrypted credentials and explicit guest opt-in.
- Guest order email and WhatsApp outbox, explicit WhatsApp opt-in, tenant-encrypted provider credentials and retry worker. Guest workers are implemented but need an external scheduler or Vercel Pro; Vercel Hobby cannot run the required five-minute schedule.
- Tenant-specific Razorpay checkout, AES-256-GCM credential vault, checkout signature verification, webhook reconciliation and idempotent payment ledger.
- Server-side role-checked branch reports with database aggregation.
- Manual subscription payment recording; no automatic recurring charge or automatic subscription extension.
- Encrypted backup and restore scripts/documentation. These scripts have not yet been run and no backup artifact or restore drill is confirmed.

## Required before a real customer can be onboarded

1. Bootstrap the first CURAKART platform owner using an existing Supabase Auth user. The platform console contains the one-time SQL instruction. Keep the owner account under CURAKART control.
2. Add server-only `SUPABASE_SERVICE_ROLE_KEY` to Vercel. It is currently absent; onboarding and server-side workers cannot operate without it.
3. Set a high-entropy `CRON_SECRET` and `NOTIFICATION_WORKER_SECRET` in Vercel. Do not put these in `NEXT_PUBLIC_*` variables.
4. Configure Supabase Auth email delivery and redirect URLs so owner invitations can be delivered.
5. Configure Brevo `BREVO_API_KEY` and a verified `BREVO_SENDER_EMAIL`; then verify the sender domain and template/content.
6. Each restaurant configures its own Meta WhatsApp Cloud API token, phone number ID, WABA ID, Graph API version and separate approved order/reservation templates matching the respective five body parameters.
7. Add INTEGRATION_ENCRYPTION_KEY (base64 32-byte key) to Vercel and store a secure offline copy; losing it makes tenant credentials unrecoverable.
8. Each restaurant must configure its own Razorpay merchant account, test keys and webhook URL. Enable online payments only after sandbox capture and webhook reconciliation are verified; never route unrelated restaurants through one CURAKART settlement account.
9. Each restaurant must configure its own Brevo and/or Meta account, verify its sender/template and confirm guest-consent workflows.
10. Configure final Basic/Standard/Premium pricing and commercial terms. Draft templates currently have no prices and remain inactive.
11. Configure an external scheduler to call /api/notifications/process and /api/notifications/orders/process every five minutes with the CRON_SECRET authorization header, or upgrade Vercel to Pro. The current Hobby plan supports only the daily 09:00 Asia/Kolkata subscription reminder cron.
12. Enable leaked-password protection in Supabase Auth settings.
13. Create an encrypted database backup, store it outside the public GitHub repository, and complete a restore drill to a fresh database.
14. Complete end-to-end tests with separate restaurant tenants and roles, including subscription expiry, feature restrictions, usage limits, reservation capacity, QR orders, inventory rollback, print workflows and notification retries.

## Current Vercel configuration snapshot

At the last inspection, the project had only these environment variable names configured:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

The following server-side variables were not present in the Vercel environment list:

- `SUPABASE_SERVICE_ROLE_KEY`
- `CRON_SECRET`
- `NOTIFICATION_WORKER_SECRET`
- `INTEGRATION_ENCRYPTION_KEY`
- `BREVO_API_KEY`
- `BREVO_SENDER_EMAIL`
- Meta WhatsApp credentials
- Razorpay credentials

No secret values are included in this document. Add them only through Vercel's environment-variable settings.

## Deployment and testing status

- A previous Vercel production deployment for commit 166587f reached READY. Later deployments first failed because Vercel Hobby rejected five-minute cron schedules; vercel.json has been corrected to keep only the daily subscription reminder. A subsequent deployment request was blocked by Vercel's free daily deployment quota (HTTP 402; retry-after 24 hours). Do not retry until the quota window resets or the user changes the Vercel plan. A READY deployment for the corrected configuration is still unverified.
- GitHub CI production type-check/build passed on the completed code commit before the final docs/cron-only changes; verify the latest workflow run before release.
- A read-only Supabase SQL smoke test passed for RLS coverage, service-role-only credential/payment tables, fixed-search-path security-definer functions, restrictive subscription policies, guest notification triggers and payment idempotency indexes.
- A rolled-back SQL test confirmed that a commercial plan missing a feature key denies that feature.
- Database-level functional checks passed for public QR menu/reservation read RPCs, QR order creation/outbox/guest email propagation, and reservation creation/outbox/WhatsApp opt-in. Test transactions were rolled back; no test orders or reservations were retained.
- Those checks found and fixed a QR phone-hash pgcrypto schema reference and direct reservation RPC branch-hours validation gap.
- Supabase reports zero critical security findings. Remaining warnings are intentional public/authenticated SECURITY DEFINER RPCs (all have fixed search_path and input/role checks) and leaked-password protection disabled in Supabase Auth.
- Guest queue workers are implemented but not scheduled yet; use an external five-minute scheduler or Vercel Pro.
- Full browser E2E, provider sandbox acceptance, encrypted backup creation and restore drill have not been completed. See docs/functional-test-plan.md.
