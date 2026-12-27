# Product requirements (first release)

## Users

| User | Main job |
| --- | --- |
| Owner | See how each property is performing |
| General manager | Run operations and handle exceptions |
| Front desk | Book, check in, take payment, check out |
| Housekeeping | See assigned rooms and update them |
| Maintenance | Work reported problems |
| Finance / auditor | Reconcile and review without changing operations |

## Phase 1 scope

Organization and property setup, sign-in, roles, room types, rooms, guests, reservations, availability, calendar, modifications, front desk dashboard, check-in, checkout.

Not in Phase 1: payment processing, OTA connections, booking engine, night audit, profit intelligence.

## Acceptance criteria

| Feature | Done when |
| --- | --- |
| Setup | A new organization can add a property, room types and rooms without developer help |
| Sign-in | Wrong passwords are rate limited; sessions expire; sign-out revokes the session |
| Roles | Every server action rejects a user without the permission, tested per role |
| Reservation | Creating one shows nightly prices and fails cleanly when nothing is available |
| Availability | Two simultaneous requests for the last room give exactly one booking |
| Calendar | Stays show by room and date; a move is rejected if it breaks a rule |
| Check-in | Blocked unless the room is assigned, vacant and clean or inspected (manager override is logged) |
| Checkout | Shows balance; an unpaid balance needs an explicit, permitted override; room becomes dirty |

## Reporting definitions

- Occupancy = rooms sold / sellable rooms available x 100. Out-of-order rooms are removed from sellable rooms.
- ADR = room revenue / rooms sold.
- RevPAR = room revenue / sellable rooms available.
- Room revenue excludes taxes and is counted on the business date it is posted.
- Reports follow USALI (12th revised edition, effective January 1, 2026) naming where practical. InnPilot does not claim full USALI reporting or net income.

## Non-functional

Responsive on desktop, tablet and phone. WCAG 2.2 AA. Common front desk actions respond in under one second at 150 rooms. Daily backups with a tested restore before any real use. Demo data is always labelled as demo data.
