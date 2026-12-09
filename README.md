# RestaurantOS

RestaurantOS is a multi-tenant restaurant and cafe operations platform built by **CURAKART**. It provides a responsive web dashboard and public QR menu/order flow for restaurants and multi-branch operators.

## Product areas

- **Workspace and branches:** tenant workspaces, branch switching, branch-scoped menu and reporting, and role-aware access.
- **Menu:** categories, menu items, pricing, availability, vegetarian labels, and branch menu setup.
- **Orders and kitchen:** dine-in, takeaway, and delivery orders; table assignment; order status progression; discounts and tax amounts.
- **Tables and QR ordering:** table availability, table-specific QR links, public menus, and customer self-ordering.
- **Reservations:** booking creation, table assignment, capacity and overlap validation, and reservation status management.
- **Customers:** customer profiles, order history, spend and activity.
- **Billing:** full and partial payment recording, payment ledger, and outstanding balance calculations.
- **Inventory:** stock-in/out adjustments, reorder levels, recipe-to-menu-item mapping, automatic ingredient consumption on order, and restoration when an order is cancelled.
- **Expenses and reports:** expense tracking, sales summaries, payment-method breakdown, expense categories, and top-selling items.
- **Staff and settings:** workspace details, staff membership/roles, and role-specific navigation.

## Technology

- Next.js 15 / React 19 / TypeScript
- Supabase Auth and PostgreSQL with Row Level Security (RLS)
- Tailwind CSS
- Vercel deployment

## Local setup

1. Install Node.js 20 or newer.
2. Install dependencies: `npm install`.
3. Create a Supabase project and copy its project URL and publishable/anon key.
4. Create a local `.env.local` file:

   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
   ```

5. Apply every SQL migration in `supabase/migrations` in filename order using the Supabase SQL Editor or Supabase CLI.
6. In Supabase Authentication settings, configure the site URL and redirect URLs for local and deployed app origins.
7. Start the development server with `npm run dev`, then open http://localhost:3000.

## Build checks

```bash
npm run lint
npm run build
```

The `lint` script currently runs the TypeScript compiler with `--noEmit`.

## QR ordering flow

1. An owner or manager configures menu items and tables.
2. The dashboard provides a public menu link and table-specific QR link.
3. A customer opens the menu, selects items and quantities, and submits an order.
4. The public database function validates the workspace, branch, menu items, quantities, optional table and request limits before creating the order.
5. The order appears in the restaurant dashboard and kitchen workflow.

Public QR ordering is intended to expose only active menu data and the narrowly scoped order-creation operation. Do not replace these database functions with broad anonymous table access.

## Inventory automation

Managers can define ingredient recipes against menu items. When an order item is created, configured ingredient quantities are deducted and recorded in the inventory-consumption ledger. When an order is cancelled, the corresponding consumption is reversed. Recipe changes do not rewrite historical consumption records.

## Roles and access

The application uses workspace membership and database RLS. The UI hides finance and administration areas from roles that should not use them, but UI visibility is not the security boundary: database policies enforce access. Review role policies whenever adding a new query, table, RPC or dashboard section.

## Backup and recovery

The Supabase Free plan does not include automatic database backups. See [Backup and recovery](docs/backup-recovery.md) for the encrypted PowerShell backup and restore scripts. Do not commit database dumps, connection strings, age private keys, or unencrypted backups to this repository.

## Deployment

The production project is connected to the GitHub repository `kunalkunar108/RestaurantOS`. Configure the two public Supabase environment variables above in Vercel and apply database migrations before directing real users to a deployment.

Demo URL: https://restaurantos-demo-kunal-s-project.vercel.app

## Before real customer rollout

- Complete end-to-end testing for every role and branch, including QR orders, reservations, payments, refunds/voids, inventory consumption and cancellation reversal.
- Verify database backup and recovery procedures.
- Configure the production domain and Supabase Auth redirect URLs.
- Set Supabase Auth minimum password length to at least 12 characters. The app enforces this for new sign-ups; configure the same limit in Supabase Auth settings so direct API sign-ups receive the same protection.
- Supabase leaked-password protection (Have I Been Pwned checks) requires the Pro plan or above; this project is currently on the Free plan, so the setting cannot be enabled without a plan upgrade.
- Review RLS policies and public RPC permissions after every schema change.
- Configure and test external payment, messaging, email or printer integrations separately; these are not implied by the current core feature set.

A successful code build does not replace end-to-end, security, operational or payment-provider verification.
