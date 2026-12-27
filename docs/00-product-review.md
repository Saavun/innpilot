# Product review

## The product in short

InnPilot is meant to run the day at a small hotel from one place: book a room, check a guest in, keep housekeeping and the front desk in agreement about room status, bill the stay, close the day, and then show the owner how the property is performing. The first users are owners and staff without an IT department, so speed of training matters as much as feature count. It is a multi-tenant web application, and it must be real software with a database, permissions and tests.

## Gaps in the current requirements

| Gap | Why it matters | Proposed default |
| --- | --- | --- |
| Overbooking policy | Many hotels oversell on purpose | Off by default; a per room type, per night limit exists in the schema |
| Cancellation and no-show fees | Affects folios and night audit | Text policy on the rate plan first; fee rules in Phase 2 |
| Deposits and pre-authorizations | Decides the check-in flow | Record-only payments until a processor sandbox is chosen |
| Tax complexity | Lodging tax can stack state, parish or county, city and flat nightly fees | Multiple dated rules per property, percent or flat; exemptions later |
| Rounding | Cents differ between systems | Round each tax rule per charge line, half up |
| Business date versus calendar date | A 1 AM check-in belongs to the previous day | Each property stores its business date; only night audit advances it |
| Offline operation | Internet drops happen at front desks | Not supported at first; printable arrivals and room list as fallback |
| Data migration | Hotels already have future reservations | CSV import for rooms, guests and future bookings before any pilot |
| Door locks, ID scanning, phone system | Common at real front desks | Out of scope; manual steps |
| Group bookings and corporate billing | Listed for Phase 4 but affects the data model | Keep one reservation able to hold many rooms now |
| Accessibility target | "Accessible contrast" is not testable | WCAG 2.2 AA |

## Contradictions and tensions

1. **Room statuses.** The list mixes occupancy (vacant, occupied), cleanliness (clean, dirty, inspected) and service state (out of order). The schema stores these as three separate fields and the screen combines them, so "Occupied Out of Order" style nonsense cannot be stored by accident.
2. **Refunds.** Front desk collects payments but must not issue unrestricted refunds, so refunds are a separate permission.
3. **Guest data deletion versus financial history.** Privacy requests may require deletion while accounting requires records. Plan: anonymize guest fields and keep ledger rows.
4. **Early full schema versus staged delivery.** Profit Intelligence tables are left out until their import formats are known.

## Main technical risks

- **Availability under concurrency.** Handled in the database with row locks, a check constraint and an exclusion constraint.
- **Money errors.** Integer cents, an append-only ledger and idempotency keys.
- **Tenant data leakage.** Row-level security plus composite foreign keys, both tested.
- **Night audit interrupted halfway.** One audit row per property and date, idempotent postings, business date advances last.
- **Time zones and daylight saving.** Stay dates are dates, not timestamps; event times are UTC.
- **Distribution access.** Booking.com currently says it is pausing new connectivity providers, so a direct connection cannot be promised. See the research notes.
- **Scope.** The full vision is many products. Phase 1 is deliberately only setup, rooms, guests, reservations, calendar, check-in and checkout.

## Needs clarification

1. Which state should the first tax and compliance assumptions be based on?
2. Is there a hotel owner or front desk worker who can check the workflows?
3. Should there be a public live demo with sample data, and on which free hosting account?
