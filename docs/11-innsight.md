# InnSight: proposed architecture and data model

InnSight is the financial intelligence module inside InnPilot. The screens exist today on **sample data**. Nothing below is built: this is the proposal to agree before adding a database or any integration.

## What exists now

| Part | Behaviour |
| --- | --- |
| Figures | Generated in `src/modules/insight/sample.ts`, labelled as sample on every page |
| Calculations | `metrics.ts`, pure functions with tests |
| Hotel configuration | Saved in a browser cookie (110 rooms, 2 unavailable to start) |
| CSV check | Read in the browser, not uploaded or saved |
| Alerts | Two fixed rules. No AI |
| Access | Sign-in and the `reports.financial` permission |

## Proposed architecture

```mermaid
flowchart LR
  F[CSV export from Innsoft PMS] --> U[Upload]
  X[Expense CSV or Excel] --> U
  U --> V[Map columns and validate] --> R[Review screen]
  R -->|approved| D[(PostgreSQL, per hotel)]
  D --> C[Calculations] --> P[InnSight pages]
  I[InnPilot reservations and folios] -.later.-> D
  U --> S[(Private file storage)]
```

InnSight stays a module of the same app, so it reuses sign-in, roles and tenant isolation. Imports are manual files. There is no live PMS connection.

## Proposed data model

```mermaid
erDiagram
  PROPERTIES ||--o{ IMPORT_BATCHES : receives
  IMPORT_BATCHES ||--o{ DAILY_ROOM_STATS : creates
  IMPORT_BATCHES ||--o{ EXPENSE_ENTRIES : creates
  EXPENSE_CATEGORIES ||--o{ EXPENSE_ENTRIES : classifies
  PROPERTIES ||--o{ ROOM_CAPACITY : "has over time"
  PROPERTIES ||--o{ FINANCIAL_DOCUMENTS : stores
  FINANCIAL_DOCUMENTS |o--o{ EXPENSE_ENTRIES : supports
```

| Table | Key columns | Rules |
| --- | --- | --- |
| `room_capacity` | effective_from, rooms, unavailable | History kept, so old months do not change when rooms do |
| `import_batches` | source, file hash, status, uploaded_by, approved_by | Same file cannot be imported twice; a batch can be reversed |
| `daily_room_stats` | business_date, rooms_sold, room_revenue_cents, batch_id | One active row per property and date |
| `expense_categories` | name, USALI-style group | Editable per hotel |
| `expense_entries` | period_start, period_end, category, amount_cents, batch_id, document_id | Integer cents; corrections are new rows |
| `financial_documents` | storage key, type, size, hash | Private storage; type and size checked |

Every table carries `organization_id` and `property_id` with row-level security, like the rest of InnPilot. Occupancy, ADR and RevPAR are calculated when read and not stored.

## Open questions

1. A sample daily export from Innsoft PMS (guest details removed), to map its real columns.
2. Which expense files does the hotel already have (payroll, utilities, OTA statements)?
3. Should complimentary and house-use rooms count as occupied?
