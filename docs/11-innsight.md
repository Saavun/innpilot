# InnSight: architecture and data model

InnSight is the financial performance module inside InnPilot. The data layer is built: approved uploads drive every page. Until then it shows labelled **sample data**, and the two are never mixed.

## How it behaves

| Part | Behaviour |
| --- | --- |
| Upload | CSV or Excel (.xlsx), room figures or expenses, 4 MB |
| Review | Columns are suggested and can be changed; every bad row is listed; nothing is saved to the figures until approval |
| Replacing | The newest approved upload wins, per date for rooms and per category and month for expenses. Lines for the same month within one file are added up |
| Undo | Reversing an upload brings back what it replaced |
| Room counts | Apply from a date, so earlier months do not change |
| Partial months | Rates use only the days with data; revenue totals are not compared |
| Documents | PDF, PNG, JPG, CSV, XLSX up to 5 MB, stored with the hotel's data behind sign-in |
| Export | Monthly figures as CSV |
| Alerts | Two fixed rules. No AI |
| Access | `reports.financial` to view, `insight.import` to change data |

## Architecture

```mermaid
flowchart LR
  F[CSV export from Innsoft PMS] --> U[Upload]
  X[Expense CSV or Excel] --> U
  U --> V[Map columns and validate] --> R[Review screen]
  R -->|approved| D[(PostgreSQL, per hotel)]
  D --> C[Calculations] --> P[InnSight pages]
  I[InnPilot reservations and folios] -.later.-> D
  B[Bills and statements] --> D
```

InnSight stays a module of the same app, so it reuses sign-in, roles and tenant isolation. Imports are manual files. There is no live PMS connection.

## Data model

```mermaid
erDiagram
  PROPERTIES ||--o{ IMPORT_BATCHES : receives
  IMPORT_BATCHES ||--o{ DAILY_ROOM_STATS : creates
  IMPORT_BATCHES ||--o{ EXPENSE_ENTRIES : creates
  EXPENSE_CATEGORIES ||--o{ EXPENSE_ENTRIES : classifies
  PROPERTIES ||--o{ ROOM_CAPACITY : "has over time"
  PROPERTIES ||--o{ FINANCIAL_DOCUMENTS : stores
```

| Table | Key columns | Rules |
| --- | --- | --- |
| `room_capacity` | effective_from, rooms, unavailable | Unavailable must be below total |
| `import_batches` | kind, file hash, status, approval order | Same file cannot be active twice; approved batches are never deleted |
| `daily_room_stats` | business_date, rooms_sold, room_revenue_cents, batch_id | Insert only |
| `expense_categories` | name | Created from uploads, case-insensitive |
| `expense_entries` | period_month, category_id, amount_cents, batch_id | Insert only; negative amounts are credits |
| `financial_documents` | name, type, size, hash, content | Content checked against its type |

Every table carries `organization_id` and `property_id` with row-level security. Occupancy, ADR and RevPAR are calculated when read and not stored.

Two changes from the first proposal: documents are stored in PostgreSQL rather than separate file storage, which keeps them under the same access rules with no extra account; expense lines are not yet linked to documents.

## Not built

- A live PMS connection. Innsoft columns have to be matched at upload until a real export is available to test against.
- Reading figures out of PDF bills.
- Forecasting.

## Open questions

1. A sample daily export from Innsoft PMS (guest details removed).
2. Should complimentary and house-use rooms count as occupied?
