# API design

The first stage uses Next.js server actions that call the same services; the HTTP API below is still to be built.

JSON over HTTPS under `/api/v1`. Sessions use an `HttpOnly`, `Secure`, `SameSite=Lax` cookie. The organization comes from the session, never from the request body.

| Method and path | Purpose | Permission |
| --- | --- | --- |
| `POST /auth/register`, `/auth/login`, `/auth/logout` | Account and session | none / session |
| `GET, POST /properties` | List and create properties | property.configure to create |
| `GET, POST /properties/{id}/room-types` | Room categories | property.configure |
| `GET, POST /properties/{id}/rooms` | Inventory | property.configure |
| `GET, POST /guests`, `PATCH /guests/{id}` | Guest records | reservations.read / write |
| `GET /properties/{id}/availability?arrival&departure` | Free room types and prices | reservations.read |
| `POST /properties/{id}/reservations` | Create a booking | reservations.write |
| `PATCH /reservations/{id}` | Change dates, type, notes (needs `version`) | reservations.write |
| `POST /reservations/{id}/cancel` | Cancel | reservations.write |
| `POST /reservations/{id}/check-in`, `/check-out` | Front desk | frontdesk.operate |
| `GET /properties/{id}/calendar?from&to` | Tape chart data | reservations.read |
| `GET /properties/{id}/front-desk` | Arrivals, departures, room counts | reservations.read |
| `POST /folios/{id}/entries` | Charge, payment, adjustment | depends on entry type |
| `POST /properties/{id}/night-audit` | Close the business date | nightaudit.run |

## Conventions

- Errors: `{ "error": { "code": "NO_AVAILABILITY", "message": "...", "fields": {} } }`.
- `400` invalid input, `401` no session, `403` no permission, `404` missing or another tenant's, `409` conflict or stale `version`.
- Every `POST` that books or moves money requires an `Idempotency-Key` header.
- Money is sent as integer cents with a currency code.
