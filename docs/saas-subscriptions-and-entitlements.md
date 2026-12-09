# SaaS subscriptions and entitlements

## Database model
- `subscription_plans`: configurable catalogue with nullable monthly/yearly prices, JSON limits and JSON feature entitlements. Basic, Standard and Premium are seeded as inactive drafts; prices and caps are deliberately not guessed.
- `tenant_subscriptions`: tenant lifecycle, plan, billing cycle, start/end dates, trial dates, grace date and internal notes.
- `subscription_payments`: appendable manual payment records (cash, UPI, bank transfer, cheque or other).
- `platform_admins`: explicit internal platform administrator allowlist.

## Existing tenant preservation
Existing workspaces are assigned an internal, non-public complimentary legacy plan. This keeps current demos accessible while CURAKART configures commercial plans. No existing restaurant operational data is changed.

## Entitlement enforcement
When a tenant has an assigned, non-pending plan, database triggers enforce configured limits on:
- active branches (`branches`)
- active memberships (`staff`)
- menu items (`menu_items`)
- monthly order count (`monthly_orders`)

A missing limit key means no cap. A numeric limit of zero allows none. A suspended, cancelled, expired, or time-expired active/trial subscription blocks new inserts in these metered tables. Workspaces without an assigned plan remain in onboarding; do not treat that as a production subscription state.

The current phase does not yet gate every feature surface (for example reports, integrations, public QR ordering and reservations). Those feature flags and all related RPC/UI entry points need a subsequent enforcement pass before commercial launch.

## Platform console
- Route: `/platform`
- Reads only tenant metadata and subscription/payment data; it does not grant platform operators broad access to restaurant orders, customer profiles or inventory.
- Platform admin access is not self-service. The owner role can change plans, subscriptions, payments and workspace status; support role is read-only. Bootstrap the initial CURAKART owner account once from Supabase SQL Editor:

```sql
insert into public.platform_admins(user_id, role)
select id, 'owner'
from auth.users
where lower(email) = lower('YOUR_LOGIN_EMAIL')
on conflict (user_id) do update set role='owner';
```

Replace the placeholder with the email used to sign in to RestaurantOS. Only promote trusted CURAKART operator accounts.

## Restaurant onboarding\n- The platform owner can create a tenant, invite its owner by email, create the first branch, create the owner membership and add a `pending_activation` subscription in one workflow.\n- The owner can alternatively be linked by an existing Supabase Auth user ID; the API verifies that the ID belongs to the entered email.\n- The server route validates the signed-in platform owner and uses `SUPABASE_SERVICE_ROLE_KEY` only server-side. Never add this key to a `NEXT_PUBLIC_` variable or browser code.\n- Configure `SUPABASE_SERVICE_ROLE_KEY` in the Vercel project environment before using onboarding. Supabase Auth email delivery must also be configured for invitation emails. If an invitation is sent but database provisioning fails, the route returns the invited user ID so the same Auth account can be reused on retry.\n- New workspaces remain pending activation; selecting a plan during onboarding does not activate service or collect payment. The owner must later activate the subscription through the platform console.\n\n## Feature entitlements\n- Feature JSON keys currently enforced at database entry points: `qr_ordering` and `reservations`. Set an explicit boolean for each key on every commercial plan.\n- A missing feature key is treated as enabled for compatibility with existing legacy workspaces; `false` explicitly disables the feature. Pending activation, suspended, cancelled, expired and time-expired subscriptions cannot use these feature-gated public entry points.\n- QR menu reads and public QR order creation check `qr_ordering`. Reservation information, live slot lookup and reservation inserts check `reservations`.\n- Other feature areas (reports, inventory, integrations and other operational surfaces) are not yet comprehensively gated and must be addressed before commercial launch.\n\n## Tenant subscription view
- Route: `/subscription`
- Workspace members can view their own plan and payment history; only workspace owners can read payment history.
- Tenant users cannot assign plans, change subscription status or record CURAKART collections.

## Manual collections
Payments are records only. Recording a payment does not automatically extend subscription expiry or activate an account. A platform operator must explicitly set subscription status and validity. This avoids treating an unverified reference or partial payment as a successful renewal.

## Before launch
- Configure plan prices, limits and features with CURAKART's actual commercial policy.
- Add feature-flag enforcement to reports, QR ordering, reservations and integrations.
- Finish automated onboarding so new workspaces are assigned a deliberate trial/plan policy.
- Add audited platform actions, tenant lifecycle notifications and a full subscription test matrix.
