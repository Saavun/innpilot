# Progress

## Completed
- Phase 0: product review, requirements, research notes, workflows, architecture, ER diagram, API design, security plan, UI design, backlog.
- SQL migrations 0001 to 0004 with database tests.

- Phase 1, first stage: sign-up and sign-in, roles enforced on every action, room types and rooms, guests, availability, booking, cancellation, calendar, overview.
- InnSight: seven pages, CSV and Excel imports with column matching, review, approval and undo, room count history, document storage, monthly CSV export. See [InnSight](11-innsight.md).
- Front desk: check-in, checkout, guest bills (folios), payments and refunds recorded by hand, extra charges, reversals, hotel-set taxes and a list of rooms to clean.
- Changing dates, extending or shortening a stay, moving rooms and bringing back a no-show.
- Night audit: posts the night's charges, marks no-shows and keeps each day's totals.
- Team: invite staff with a one-time link, choose a role, remove access.

## Pending
- Guest search and merge screens. Changing the number of guests or the agreed rate.
- Housekeeping and maintenance roles and screens.
- A payment processor. Payments are records only and no card data is stored.
- InnSight: linking expense lines to documents, forecasting, a PMS connection.

## Known limits
- The night audit is run by a person, one day at a time. No no-show fee is charged.
- Invite links are copied by hand; InnPilot sends no email.
- No tax is charged until the hotel enters its own rates, and no rate is built in. Booking prices are shown before tax. One base rate per room type.
- Not production ready: no MFA, password reset, login rate limit by address, or security review. Load has not been tested, and the PostgreSQL server connection path has only been run through PGlite.
- Availability counts are stored per room type and night; a bulk import must go through the reservation tables so triggers keep them correct.
- Global auth tables are not yet separated into their own database role.
- Research is from public pages only, with no hotel interviews.
- Concurrency rules are enforced by constraints, but a true multi-connection load test needs a PostgreSQL server and is still to do (the test database runs one connection).

## Database changes
- 0001 tenancy and inventory, 0002 reservations, 0003 billing and operations, 0004 isolation and roles, 0005 InnSight data, 0006 staff invites.
