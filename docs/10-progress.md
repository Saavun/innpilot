# Progress

## Completed
- Phase 0: product review, requirements, research notes, workflows, architecture, ER diagram, API design, security plan, UI design, backlog.
- SQL migrations 0001 to 0004 with database tests.

- Phase 1, first stage: sign-up and sign-in, roles enforced on every action, room types and rooms, guests, availability, booking, cancellation, calendar, overview.
- InnSight first stage: seven pages with navigation, dashboard and charts on sample data, editable hotel configuration, local CSV check.

## Pending
- Changing or extending a booking, moving rooms, guest search and merge screens.
- Front desk, check-in and checkout.
- Inviting staff (roles exist; there is no screen yet).
- InnSight storage, imports and documents, after the [data model](11-innsight.md) is agreed.

## Known limits
- Taxes are not calculated; prices are shown before tax. One base rate per room type.
- Not production ready: no MFA, password reset, login rate limit by address, or security review. Load has not been tested, and the PostgreSQL server connection path has only been run through PGlite.
- Availability counts are stored per room type and night; a bulk import must go through the reservation tables so triggers keep them correct.
- Global auth tables are not yet separated into their own database role.
- Research is from public pages only, with no hotel interviews.
- Concurrency rules are enforced by constraints, but a true multi-connection load test needs a PostgreSQL server and is still to do (the test database runs one connection).

## Database changes
- 0001 tenancy and inventory, 0002 reservations, 0003 billing and operations, 0004 isolation and roles.
