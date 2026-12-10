# RestaurantOS functional acceptance test plan

## Current test status

- Supabase schema/security smoke test: passed against the connected project.
- Commercial-plan missing-feature fail-closed check: passed in a rolled-back SQL transaction.
- Public QR menu and reservation information/slot RPCs: returned expected JSON shapes under the anon database role.
- QR order transaction: passed in a rolled-back transaction; verified order creation, guest email propagation, two per-channel outbox jobs and WhatsApp opt-in default false.
- Public reservation transaction: passed in a rolled-back transaction after temporarily opening the test branch for one slot; verified booking validation, outbox enqueue and explicit WhatsApp opt-in propagation.
- During these checks, a pgcrypto schema reference bug in QR phone hashing and missing branch-hours validation in direct reservation creation were found and fixed.
- Supabase security scan: zero critical findings. Remaining warnings are intentional public/authenticated SECURITY DEFINER RPCs with fixed search_path and the Auth leaked-password-protection setting.
- GitHub CI: production type-check/build passed on the latest completed code commit before the final documentation/cron-only changes; verify the newest workflow run before release.
- Full browser E2E, provider sandbox tests, backup creation and restore drill: not run. Required credentials and an isolated restore target are not configured.

## Test environment prerequisites

1. A deployed build with SUPABASE_SERVICE_ROLE_KEY, INTEGRATION_ENCRYPTION_KEY, CRON_SECRET and NOTIFICATION_WORKER_SECRET configured.
2. One platform owner, one support admin, two restaurant tenants and separate owner/manager/cashier/waiter/kitchen accounts.
3. Basic, Standard and Premium plans activated with test-only prices/limits; do not alter live customer subscriptions to run cap tests.
4. Tenant-owned Razorpay test credentials, Brevo verified test sender and Meta test WABA with separately approved order/reservation templates.
5. External scheduler invoking both guest notification workers every five minutes.
6. A separate empty Supabase project for the restore drill.

## Core restaurant operations

| Area | Acceptance scenario | Expected result |
|---|---|---|
| Workspace | Sign in, create workspace and first branch | Tenant data stays isolated; owner membership is active |
| Branches | Create, edit, disable and switch branches | Branch-specific menu, orders, tables and reports remain scoped |
| Menu | Create categories/items, change price/availability, copy to branch | Public menu only shows available items for selected branch |
| QR ordering | Scan branch/table QR, add items, submit order | Order has correct tenant/branch/table and current prices |
| Kitchen | Accept, prepare, ready, serve and complete order | Valid transitions only; kitchen role cannot access billing/management |
| Inventory | Add ingredients/recipes, receive stock, order menu item | Stock deducts once; ledger records consumption |
| Inventory rollback | Cancel an eligible order | Stock restoration is recorded exactly once |
| POS and billing | Apply discount/tax, record full and partial cash/UPI/card payments | Totals and outstanding balance reconcile |
| Tables | Assign dine-in order and edit table capacity/status | Invalid or disabled table assignments are rejected |
| Reservations | Submit public booking, confirm/cancel, change table | Capacity, hours and table-overlap checks are enforced |
| Customers | Place repeat orders and inspect customer profile | Order history and spend are tenant-scoped |
| Expenses | Record/edit/delete expense where permitted | Branch report totals reconcile to ledger |
| Reports | Load current-month branch report as owner/manager | Aggregates match source records; cashier/waiter/kitchen cannot call report RPC |
| Printing | Print bill and KOT | Bill includes payment/outstanding; KOT omits prices |

## SaaS and entitlements

- Bootstrap first platform owner; verify support admin is read-only.
- Onboard a new tenant with invite and existing-user paths; verify duplicate slug and failed-invite recovery.
- Activate subscription manually; verify pending activation cannot create operational records.
- Exercise each resource cap: branches, staff, menu items, monthly orders, active tables and monthly reservations.
- Run concurrent create requests at the last remaining quota slot; only one should succeed.
- Toggle each feature off and verify both UI and direct API/RPC denial: QR ordering, reservations, inventory, integrations and reports.
- Test trial expiry, active expiry, past-due grace, suspension, cancellation and reactivation.
- Verify workspace suspension disables active memberships and restores only memberships that were active before suspension.
- Verify platform audit entries for plan/subscription/payment/admin/tenant changes and last-owner protection.
- Verify subscription payment recording does not automatically extend or renew a subscription.

## Guest automation

- Place QR order with email; verify one email job is queued for each applicable order event.
- Place QR order with WhatsApp consent; verify one WhatsApp job is queued.
- Place QR order without WhatsApp consent; verify WhatsApp job is skipped and no message is sent.
- Change order status through each valid transition; verify event order and idempotent enqueue.
- Submit reservation with and without WhatsApp consent; verify only opted-in guest receives updates.
- Test disabled channel, missing tenant credentials, unapproved template, provider rejection, timeout, retry backoff and stale-job reclaim.
- Replay a webhook/job and verify duplicate delivery/payment records are not created.
- Verify delivery history masks recipient details and records provider result/error.

## Online payment integration

- Use a restaurant's own Razorpay test account and INR currency.
- Complete a QR guest checkout; verify checkout amount equals the outstanding amount, not client-supplied data.
- Verify checkout signature and payment.captured webhook; payment ledger records the captured amount once.
- Replay the same webhook; no duplicate ledger row.
- Test invalid signature, unknown gateway order, wrong amount/currency, failed payment and partial payment.
- Verify an already-paid order cannot create another checkout.
- Verify one open gateway checkout per order and that disabled/ineligible integrations reject checkout.
- Do not enable live mode until sandbox tests and settlement ownership are verified.

## Backup and recovery

- Create an age key pair and keep its identity offline.
- Run scripts/backup.ps1; verify the archive decrypts and includes all expected SQL/manifest files.
- Copy the encrypted archive to private off-site storage.
- Restore into a fresh empty Supabase project using scripts/restore.ps1.
- Compare table counts, indexes, functions, RLS policies, triggers and key business records.
- Reconfigure Auth users/settings, SMTP, extensions, Realtime, API secrets, integration encryption key and Vercel environment variables.
- Record the restore date, duration, mismatches and remediation. Do not call the backup process proven until this drill passes.

## Release gate

Do not mark RestaurantOS production-ready until all required scenarios above pass, external provider credentials are verified, a restorable encrypted backup exists, and the production deployment is READY on the corrected Hobby-compatible cron configuration or a supported external scheduler.
