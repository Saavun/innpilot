# Architecture

A modular monolith: one deployable web app with clear internal modules. Small team, one database transaction for each business action, and no network calls between services that can half fail.

```mermaid
flowchart LR
  U[Browser: desk, tablet, phone] -->|HTTPS| W[Next.js app]
  subgraph W2[Server]
    W --> A[API route handlers: validate and authorize]
    A --> S[Domain services: setup, reservations, front desk, billing, housekeeping]
  end
  S --> D[(PostgreSQL with row-level security)]
  S -.-> P[Payment processor, later]
  S -.-> C[Channel manager, later]
  S -.-> O[Object storage, later]
```

| Choice | Why | Alternative considered |
| --- | --- | --- |
| TypeScript | One language across UI and server | Separate backend language |
| Next.js and React | Pages and API in one project | SPA plus separate API service |
| Tailwind and shadcn/ui | Consistent, accessible components you own | Heavier UI kits |
| PostgreSQL | Transactions, exclusion constraints, row-level security | Document databases cannot enforce these rules as well |
| Plain SQL migrations | The important rules are SQL and should be readable | ORM-generated schema |
| PGlite in tests | Real PostgreSQL behavior with no server to install | Docker PostgreSQL |
| Own session table with argon2id | Portable, revocable sessions | Vendor auth, which ties users to one host |
| Zod | Validate every request at the edge | Hand-written checks |
| GitHub Actions | Free tests on each push | Other CI |

## Module layout (target)

```
app/                 pages and API routes
src/modules/<name>/  service, queries, validation, tests
src/lib/             auth, db transaction helper, money, business date
db/migrations/       SQL, applied in order
```

The UI never talks to the database. Each service call opens a transaction, sets `app.organization_id` and `app.user_id`, checks the permission, then writes.

## Deployment

Development runs locally. A demo could use a free tier such as Vercel with Supabase PostgreSQL; check current limits and terms before choosing, since free tiers often restrict commercial use and backups. A real hotel pilot needs paid hosting with point-in-time recovery, error monitoring and a tested restore.
