# Public reservation booking

## Customer booking URL
Use the branch-specific URL:
`https://YOUR-RESTAURANTOS-DOMAIN/book/<tenant-slug>?branch=<branch-slug>`

The Branch Directory in RestaurantOS now exposes a **Public booking page** link for each branch. Share that link on Google Business Profile, Instagram, the restaurant website or a QR code.

## Customer flow
1. Customer enters name and phone number.
2. Customer selects party size, preferred date/time and visit duration.
3. Customer can add special requests.
4. The server checks the branch's active seating capacity and overlapping reservations.
5. A request is created with status `pending`; the restaurant reviews it and confirms, declines/cancels, or assigns a table in the Reservations workspace.

## Important operating rules
- This is a reservation request, not an instant confirmed booking. No table is promised until staff confirms it.
- The requested time must be at least 30 minutes in the future and within 60 days.
- Duration options: 60, 90, 120 or 180 minutes.
- Capacity checks are serialized per branch to reduce concurrent overbooking.
- Public request rate limits: 3 requests per phone hash and 12 per IP per 24 hours.
- Branch must have active dining tables configured before public booking is accepted.
- Opening hours and live slot grids are not yet configurable. The date/time picker accepts a requested time; restaurant staff must confirm service availability.
- No payment is collected and no email or WhatsApp notification is sent in this phase.
