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

## Tenant subscription view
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
