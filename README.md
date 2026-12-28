![InnPilot](docs/banner.svg)

A property management system for independent hotels, with **InnSight**, a financial performance module.

`TypeScript` · `Next.js` · `React` · `PostgreSQL` · `Tailwind CSS`

> **In development.** The first working stage is here. All figures and guests in the screenshots are sample data. It is not ready to run a real hotel.

## InnSight

Upload a CSV or Excel report, match the columns, check it and approve it. Occupancy, ADR, RevPAR, revenue trend and expense breakdown update from your data, and any upload can be undone.

![InnSight overview dashboard showing sample data](docs/screens/insight.png)

## Front desk

Rooms, availability, booking and a calendar that will not double-book. Check guests in and out, keep their bill, record payments and see which rooms need cleaning. Extend a stay, move rooms, close the day with a night audit and invite staff by link.

![Reservation calendar with sample guests](docs/screens/calendar.png)

![Guest bill with sample charges and a demo tax](docs/screens/folio.png)

## Built to be hard to get wrong

| Guarantee | How |
| --- | --- |
| A room is never booked twice | Exclusion constraint on room and dates |
| Room types are not oversold | Nightly inventory with a check constraint |
| Billing history cannot be edited | Append-only ledger |
| One hotel group never sees another's data | Row-level security and composite keys |

## Run it

Needs Node 22 or newer. No database server required.

```bash
npm install
npm run seed   # optional: a demo hotel, sign in with demo@example.com / demo-password-only
npm run dev    # http://localhost:3000
npm test
```

The demo account is for your own machine. Do not run the seed on a shared server. Set `DATABASE_URL` to use a PostgreSQL server.

## Built with open source

| Project | Used for | License |
| --- | --- | --- |
| [Next.js](https://github.com/vercel/next.js) and [React](https://github.com/facebook/react) | Web app | MIT |
| [Tailwind CSS](https://github.com/tailwindlabs/tailwindcss) | Styling | MIT |
| [PGlite](https://github.com/electric-sql/pglite) | PostgreSQL with no server to install | Apache-2.0 |
| [node-postgres](https://github.com/brianc/node-postgres) | PostgreSQL driver | MIT |
| [Zod](https://github.com/colinhacks/zod) | Input validation | MIT |
| [read-excel-file](https://gitlab.com/catamphetamine/read-excel-file) | Excel imports | MIT |
| [write-excel-file](https://gitlab.com/catamphetamine/write-excel-file) | Excel test files | MIT |
| [napi-rs argon2](https://github.com/napi-rs/node-rs) | Password hashing | MIT |
| [TypeScript](https://github.com/microsoft/TypeScript) and [tsx](https://github.com/privatenumber/tsx) | Language and test runner | Apache-2.0, MIT |

## Read more

| | |
| --- | --- |
| **Plan** | [Product review](docs/00-product-review.md) · [Requirements](docs/01-prd.md) · [Competitor research](docs/02-competitor-research.md) |
| **Design** | [Workflows](docs/03-workflows.md) · [Architecture](docs/04-architecture.md) · [Database](docs/05-database.md) · [API](docs/06-api-design.md) · [Security](docs/07-security-plan.md) · [Screens](docs/08-ui-design.md) · [InnSight](docs/11-innsight.md) |
| **Progress** | [Backlog](docs/09-backlog.md) · [Status and known limits](docs/10-progress.md) |
