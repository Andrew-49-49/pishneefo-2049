# Backend

API-only Express 5 application on PostgreSQL (Prisma 6). ES modules, Node >=20.12.

```sh
npm ci                      # also generates the Prisma client
cp .env.example .env        # then set DATABASE_URL (skip if .env already exists)
npm run db:deploy           # create / update tables
npm run dev                 # http://localhost:4000/api/health
npm start                   # production (NODE_ENV=production)
```

`backend/.env` is loaded automatically; variables already set in the shell win.

| Command | Purpose |
| --- | --- |
| `npm run db:status` | Show pending migrations |
| `npm run db:migrate-sqlite` | Copy the old SQLite data into PostgreSQL and verify it |
| `npm run db:seed` | Starter catalogue for an EMPTY database (not for an existing shop) |
| `npm test`, `test:integrity`, `test:postgres` | Tests; need `TEST_DATABASE_URL` |

See [../docs/DATABASE.md](../docs/DATABASE.md) for schema, API, backup, rollback and deployment.
