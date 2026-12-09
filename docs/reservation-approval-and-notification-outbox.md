# Reservation approval and notification readiness

## Staff workflow
- Public and staff-created reservations begin in `pending`.
- Front-desk roles (owner, manager, cashier, waiter) can transition a booking through the database RPC:
  - Pending → Confirmed or Cancelled
  - Confirmed → Seated or Cancelled
  - Seated → Completed
- Terminal states cannot be reopened through this workflow.
- Direct authenticated UPDATE/DELETE access to reservations is revoked. The RPC checks active tenant membership and role, locks the reservation row, validates the transition, and writes the new status.

## Notification outbox
A database trigger records one idempotent event per reservation/event type:
- `reservation_requested`
- `reservation_confirmed`
- `reservation_cancelled`
- `reservation_seated`
- `reservation_completed`

Each event stores a minimal delivery snapshot: restaurant and branch names, timezone, guest name and phone, party size, reservation timestamp/duration, current status and notes. The outbox is not readable by tenant clients; service-role workers only can access it.

## Current boundary
This phase creates durable events, not delivery. No email or WhatsApp messages are sent. A future worker must claim jobs safely, resolve tenant channel preferences, render approved templates, call Brevo or Meta, record provider message IDs, retry transient failures with backoff, and dead-letter permanent failures. Provider credentials remain server-side environment variables and are never stored in the outbox.

## Operational notes
- Existing reservation statuses are not rewritten.
- Events are idempotent per reservation and event type; a repeated same event does not create duplicate rows.
- No customer-facing public reservation lookup/reference page is included in this phase.
