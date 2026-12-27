![InnPilot](docs/banner.svg)

A property management system for independent hotels and motels with about 30 to 150 rooms.

`TypeScript` · `PostgreSQL` · `Next.js (next stage)`

> **Where it stands:** planning and database are done. The application is being built next. There is no live demo yet, and it is not ready to run a real hotel.

## The idea

Small hotels often run without an IT team. InnPilot aims to make the daily work (booking, check-in, housekeeping, billing, closing the day) simple to learn and hard to get wrong.

## What the database already guarantees

| Guarantee | How |
| --- | --- |
| A room is never booked twice | Exclusion constraint on room and dates |
| Room types are not oversold | Nightly inventory with a check constraint |
| Money history cannot be edited | Append-only ledger, corrections are new entries |
| One hotel group never sees another's data | Row-level security and composite keys |

Each rule has a test that runs against real PostgreSQL.

## Try it

Needs Node 20 or newer. No database server required.

```bash
npm install
npm test
```

## Read more

| | |
| --- | --- |
| **Plan** | [Product review](docs/00-product-review.md) · [Requirements](docs/01-prd.md) · [Competitor research](docs/02-competitor-research.md) |
| **Design** | [Workflows](docs/03-workflows.md) · [Architecture](docs/04-architecture.md) · [Database](docs/05-database.md) · [API](docs/06-api-design.md) · [Security](docs/07-security-plan.md) · [Screens](docs/08-ui-design.md) |
| **Progress** | [Backlog](docs/09-backlog.md) · [Status and known limits](docs/10-progress.md) |
