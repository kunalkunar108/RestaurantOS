# Branch opening hours and live reservation slots

## Configure a branch
Open RestaurantOS → Branches → Reservation opening hours. Select each day as Open or Closed, set opening and closing time, and choose the slot interval (15, 30 or 60 minutes). Save the weekly schedule for the currently selected branch. Only owners and managers can edit it.

Existing branches receive seven closed-day rows during migration. Newly created branches receive the same closed-by-default schedule. No restaurant hours are guessed or enabled automatically.

## Customer booking
The public booking page requests live slots for the selected date, guest count and visit duration. A slot is returned only if:
- The branch is open on that weekday.
- The complete requested duration fits before closing.
- The current reservation capacity is sufficient for that interval.
- The slot is at least 30 minutes in the future.

The final reservation insert independently validates that the selected time falls inside configured hours and aligns to the configured slot interval. Capacity checks remain serialized per branch to reduce race-condition overbooking.

## Current limits
- Weekly recurring hours only; special holiday/one-off closures are not configured yet.
- Overnight opening windows (for example 18:00–02:00) are not supported.
- Capacity is calculated using the sum of active table seats. This is a conservative aggregate capacity model, not a table-combination/seat-map allocator.
- Public requests remain pending until staff confirms them.
