# Progress

## Completed
- Phase 0: product review, requirements, research notes, workflows, architecture, ER diagram, API design, security plan, UI design, backlog.
- SQL migrations 0001 to 0004 with 9 passing database tests.

## Pending
- Phase 1 application (see backlog).

## Known limits
- No application or user interface yet.
- Availability counts are stored per room type and night; a bulk import must go through the reservation tables so triggers keep them correct.
- Global auth tables are not yet separated into their own database role.
- Research is from public pages only, with no hotel interviews.
- Concurrency rules are enforced by constraints, but a true multi-connection load test needs a PostgreSQL server and is still to do (the test database runs one connection).

## Database changes
- 0001 tenancy and inventory, 0002 reservations, 0003 billing and operations, 0004 isolation and roles.
