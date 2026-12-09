# SaaS subscriptions and entitlements

## Database model
- `subscription_plans`: configurable catalogue with nullable monthly/yearly prices, JSON limits and JSON feature entitlements. Basic, Standard and Premium are seeded as inactive drafts; commercial prices and caps are deliberately not guessed.
- `tenant_subscriptions`: tenant lifecycle, plan, billing cycle, start/end dates, trial dates, grace date and internal notes.
- `subscription_payments`: append-only manual collection records (cash, UPI, bank transfer, cheque or other).
- `platform_admins`: explicit internal platform administrator allowlist.

## Existing tenant preservation
Existing workspaces are assigned an internal, non-public complimentary legacy plan. This keeps existing demos accessible while CURAKART configures commercial plans. No existing restaurant operational data is changed.

## Numeric usage limits
Database triggers enforce configured limits on:
- Active branches (`branches`)
- Active memberships (`staff`)
- Menu items (`menu_items`)
- Monthly orders (`monthly_orders`)

A missing limit key means no cap; zero means no usage is allowed. Suspended, cancelled, expired or time-expired subscriptions block new inserts/reactivations in metered tables. Existing rows are not deleted when a limit is reached.

## Feature entitlements
The plan's `features` JSON supports explicit booleans. Currently enforced:
- `qr_ordering`: public menu reads and public QR order placement.
- `reservations`: public reservation info, slot lookup and reservation creation.
- `inventory`: inventory and recipe table access, enforced by restrictive RLS policies.
- `integrations`: integration preferences and delivery-log access, enforced by restrictive RLS policies.
- `reports`: Reports navigation and screen visibility in the restaurant app.

For compatibility, a missing feature key is treated as enabled. Set every key explicitly on commercial plans. Pending activation, suspended, cancelled, expired and time-expired subscriptions are denied at feature-gated entry points. Reports are currently a UI entitlement because the same underlying orders remain readable for normal order operations; it is not a separate data-isolation boundary.

## Usage snapshot
`get_tenant_usage_snapshot(tenant_id)` returns the current subscription status, limits, feature access and usage counters for branches, staff, menu items and monthly orders. It requires an authenticated active tenant membership. The RestaurantOS Subscription page displays these counters and feature access.

## Platform console
- Route: `/platform`.
- Platform admin access is an explicit allowlist. The owner role can manage plans, subscriptions, manual payments and workspace status. Support role is read-only.
- Bootstrap the first trusted CURAKART owner account once from Supabase SQL Editor:

```sql
insert into public.platform_admins(user_id, role)
select id, 'owner'
from auth.users
where lower(email) = lower('YOUR_LOGIN_EMAIL')
on conflict (user_id) do update set role='owner';
```

Replace the placeholder with the email used to sign in to RestaurantOS. Only promote trusted operator accounts.

## Restaurant onboarding
- The platform owner can create a tenant, invite its owner by email, create the first branch, create the owner membership and add a `pending_activation` subscription.
- An existing Supabase Auth user can be linked by ID; the API verifies the ID matches the entered email.
- The server route validates the signed-in platform owner and uses `SUPABASE_SERVICE_ROLE_KEY` only server-side. Never expose this key in browser code or a `NEXT_PUBLIC_` variable.
- Add `SUPABASE_SERVICE_ROLE_KEY` to Vercel server-side environment variables before using onboarding. Supabase Auth email delivery must also be configured.
- If an invitation is sent but workspace provisioning fails, the route returns the invited user ID so the same Auth account can be reused on retry.
- New workspaces remain pending activation. Selecting a plan during onboarding does not activate service or collect payment.

## Tenant subscription view
- Route: `/subscription`.
- Workspace members can view their own plan and usage. Payment history is restricted by existing tenant RLS.
- Tenant users cannot assign plans, change subscription status or record CURAKART collections.

## Manual collections
Payments are records only. Recording a payment does not automatically extend subscription expiry or activate an account. A platform operator must explicitly set subscription status and validity. CURAKART subscription collections remain manual; restaurant customer order payments are a separate workflow.

## Remaining before commercial launch
- Configure actual Basic, Standard and Premium prices, numeric limits and explicit feature flags.
- Finish a server-side reporting endpoint if reports need strict feature isolation from underlying order data.
- Add comprehensive feature entitlements for remaining operational surfaces.
- Add audited platform actions, tenant lifecycle notifications, and a complete subscription test matrix.
- Configure service-role environment and Auth email delivery; complete owner bootstrap.
- Run functional tests and a restore drill. CI build success is not functional verification.
