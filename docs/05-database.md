# Database design

Migrations are in [`db/migrations`](../db/migrations).

```mermaid
erDiagram
  ORGANIZATIONS ||--o{ PROPERTIES : owns
  ORGANIZATIONS ||--o{ MEMBERSHIPS : has
  USERS ||--o{ MEMBERSHIPS : holds
  ROLES ||--o{ MEMBERSHIPS : grants
  ROLES ||--o{ ROLE_PERMISSIONS : includes
  PERMISSIONS ||--o{ ROLE_PERMISSIONS : listed
  PROPERTIES ||--o{ ROOM_TYPES : defines
  ROOM_TYPES ||--o{ ROOMS : groups
  ROOM_TYPES ||--o{ ROOM_TYPE_INVENTORY : "one per night"
  ROOMS ||--o{ AVAILABILITY_BLOCKS : blocked_by
  ORGANIZATIONS ||--o{ GUESTS : keeps
  GUESTS ||--o{ RESERVATIONS : books
  RESERVATIONS ||--o{ RESERVATION_ROOMS : contains
  RESERVATION_ROOMS ||--o{ RESERVATION_NIGHTS : priced_by
  ROOMS |o--o{ RESERVATION_ROOMS : assigned
  RATE_PLANS ||--o{ ROOM_RATES : sets
  RESERVATIONS ||--o{ FOLIOS : billed_on
  FOLIOS ||--o{ FOLIO_ENTRIES : ledger
  FOLIOS ||--o{ PAYMENT_TRANSACTIONS : processor_records
  PROPERTIES ||--o{ TAX_RULES : configures
  PROPERTIES ||--o{ NIGHT_AUDITS : closes
  ROOMS ||--o{ HOUSEKEEPING_TASKS : cleaned_by
  ROOMS |o--o{ MAINTENANCE_REQUESTS : has
  ORGANIZATIONS ||--o{ AUDIT_LOGS : records
```

## Rules the database enforces

| Rule | How |
| --- | --- |
| No double-booked room | Exclusion constraint on room and date range |
| No overselling | `room_type_inventory` row per night with a check constraint, updated under row locks |
| Valid status changes | Trigger with the allowed transitions |
| No cross-tenant references | Composite foreign keys that include `organization_id` |
| No cross-tenant reads or writes | Row-level security; no organization set means no rows |
| Ledger cannot be edited | Triggers reject update and delete; permissions revoked |
| No duplicate postings | Unique idempotency key per property |
| One night audit per date | Unique constraint |

## Money, time and history

- Amounts are `bigint` cents. Floating point is never used.
- Stay dates are `date`; event times are `timestamptz` in UTC, shown in the property's time zone.
- Reservations, ledger rows and audit logs are cancelled or reversed, not deleted. Rooms and room types are archived.

## Deferred tables

Imports, expenses, payroll, anomalies and recommendations (Phase 3); invoices, receipts, shifts and integration tables (Phase 2 to 4). They get added by migration when their workflows are defined, so the schema does not guess.
