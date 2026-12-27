# Backlog (Phase 1)

Each task ships with tests. "Files" are the planned locations.

| # | Objective and requirements | Files | Database | API | Accept when | Tests |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | App foundation: Next.js, TypeScript, Tailwind, DB transaction helper, CI | `app/`, `src/lib/` | none | health check | App starts and CI passes | build, migration |
| 2 | Money and business date helpers | `src/lib/money.ts`, `date.ts` | none | none | No floating point; cutoff and time zone correct | unit, DST cases |
| 3 | Sign-up, sign-in, sessions | `src/modules/auth/` | users, sessions | `/auth/*` | Lockout and expiry work | auth, expired session |
| 4 | Roles and permission guard | `src/modules/access/` | memberships | guard on all routes | Each role limited correctly | role matrix, cross-tenant |
| 5 | Property, room types, rooms | `src/modules/setup/` | existing | setup routes | A hotel can be set up in the UI | validation, permissions |
| 6 | Guest records and duplicate hints | `src/modules/guests/` | existing | `/guests` | Search by name, phone, email | search, tenant |
| 7 | Rates and availability | `src/modules/availability/` | rate tables | availability | Counts match bookings and blocks | overlap, blocks |
| 8 | Create, change, cancel reservations | `src/modules/reservations/` | existing | reservation routes | Last room sells once | concurrency, extend, cancel |
| 9 | Calendar | `app/calendar/` | none | calendar | Moves obey all rules | move, filter |
| 10 | Front desk, check-in, checkout, walk-in | `src/modules/frontdesk/` | folios | check-in/out | Balance and room status rules hold | early, late, balance, room move |
| 11 | Labelled demo data seed | `db/seed/` | none | none | One command, clearly marked demo | seed runs |

Later phases follow the roadmap: operations and night audit (2), reports and profit intelligence (3), advanced PMS (4), distribution (5), commercial readiness (6).
