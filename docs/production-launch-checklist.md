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
- Reservation notification outbox and Meta WhatsApp worker.
- Manual subscription payment recording; no automatic recurring charge or automatic subscription extension.
- Encrypted backup and restore scripts/documentation. These scripts have not yet been run and no backup artifact or restore drill is confirmed.

## Required before a real customer can be onboarded

1. Bootstrap the first CURAKART platform owner using an existing Supabase Auth user. The platform console contains the one-time SQL instruction. Keep the owner account under CURAKART control.
2. Add server-only `SUPABASE_SERVICE_ROLE_KEY` to Vercel. It is currently absent; onboarding and server-side workers cannot operate without it.
3. Set a high-entropy `CRON_SECRET` and `NOTIFICATION_WORKER_SECRET` in Vercel. Do not put these in `NEXT_PUBLIC_*` variables.
4. Configure Supabase Auth email delivery and redirect URLs so owner invitations can be delivered.
5. Configure Brevo `BREVO_API_KEY` and a verified `BREVO_SENDER_EMAIL`; then verify the sender domain and template/content.
6. Configure Meta WhatsApp Cloud API token, phone number ID, WABA ID, app secret, verify token, Graph API version and an approved template matching the worker's five body parameters.
7. If online guest payments are commercially required, configure a tenant-appropriate Razorpay account and implement/verify its signed checkout and webhook reconciliation before enabling the payment switch. Do not enable a single CURAKART settlement account as if it belonged to every restaurant.
8. Configure final Basic/Standard/Premium pricing and commercial terms. Draft templates currently have no prices and remain inactive.
9. Confirm the Vercel plan supports the configured cron schedule. The source contains a daily 09:00 Asia/Kolkata subscription reminder schedule, but actual cron execution is not verified.
10. Enable leaked-password protection in Supabase Auth settings.
11. Create an encrypted database backup, store it outside the public GitHub repository, and complete a restore drill to a fresh database.
12. Complete end-to-end tests with separate restaurant tenants and roles, including subscription expiry, feature restrictions, usage limits, reservation capacity, QR orders, inventory rollback, print workflows and notification retries.

## Current Vercel configuration snapshot

At the last inspection, the project had only these environment variable names configured:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

The following server-side variables were not present in the Vercel environment list:

- `SUPABASE_SERVICE_ROLE_KEY`
- `CRON_SECRET`
- `NOTIFICATION_WORKER_SECRET`
- `BREVO_API_KEY`
- `BREVO_SENDER_EMAIL`
- Meta WhatsApp credentials
- Razorpay credentials

No secret values are included in this document. Add them only through Vercel's environment-variable settings.

## Deployment and testing status

- GitHub Actions CI has passed for the subscription limit, UI usage meter, WhatsApp phone parsing and public reservation rate-limit commits.
- A Vercel production deployment for commit `166587f` reached READY.
- The later database policy hardening migration is applied and committed; its latest CI run was still in progress at the last check.
- No full end-to-end functional test or production launch acceptance has been completed.
