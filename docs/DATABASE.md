# Pishneefo 2049 — database and system guide

## Architecture

```
Browser ── React 19 + Vite (:3000)
             │  /api  (Vite proxy in dev; same-origin reverse proxy in production)
             ▼
           Express 5 (:4000) ── Prisma 6 (connection pool) ── PostgreSQL (:5432, schema public)
```

- Storefront: `frontend/src/services/storefrontApi.ts` (public endpoints).
- Admin: `/#admin` (full management) and `/admin` (Admin Studio: orders and products). Both use `frontend/src/admin/api.ts` and the same session cookie. The first administrator is created on the `/#admin` first-run screen.
- The cart stays in the browser (`localStorage`); only product ids and quantities matter, and the server re-prices everything.
- SQLite is no longer used at runtime. `better-sqlite3` remains a dev dependency for the one-off data migration.

## ER diagram

```mermaid
erDiagram
  users ||--o{ sessions : has
  users ||--o{ audit_logs : writes
  categories ||--o{ products : groups
  products ||--o{ product_images : has
  products |o--o{ order_items : "referenced by"
  products |o--o{ custom_bracelet_items : "referenced by"
  products |o--o{ stock_movements : tracks
  bracelet_bases |o--o{ stock_movements : tracks
  customers |o--o{ orders : places
  orders ||--|{ order_items : contains
  orders ||--o| payments : has
  orders ||--o| shipments : has
  orders ||--o{ order_status_history : records
  orders |o--o{ stock_movements : causes
  order_items ||--o| custom_bracelets : "configured as"
  custom_bracelets ||--o{ custom_bracelet_items : "charm positions"
```

Standalone tables: `settings`, `exchange_rates`, `journal`, `faqs`, `media`, `login_attempts`.

## Tables

| Table | Contents | Key rules |
| --- | --- | --- |
| `users` | Administrators; scrypt hash + salt | unique `username`; role `admin` |
| `sessions` | SHA-256 of the cookie token, expiry | cascade with user |
| `login_attempts` | Failed-login counter per IP | |
| `categories` | 7 product categories | unique `name` |
| `products` | Charms: price, stock, material, flags | `price > 0`, `stock >= 0`, unique `slug`, `active` |
| `product_images` | Gallery URLs in order | unique (product, position) |
| `media` | Uploaded photos (bytes) | admin upload, max 2 MB PNG/JPEG/WebP |
| `bracelet_bases` | One per builder finish | `stock` NULL = not tracked |
| `stock_movements` | Ledger: initial, order, cancel, adjustment, migration | `stock_after >= 0` |
| `customers` | Guest customers by lower-cased email | unique `email` |
| `orders` | Contact/address snapshot, totals, fulfilment status | unique `code`, unique `idempotency_key`; transition trigger |
| `order_items` | Name, SKU, price, quantity at order time | `quantity > 0` |
| `custom_bracelets`, `custom_bracelet_items` | Finish, size, base price; charm per position with price | unique (bracelet, position) |
| `payments` | COD method, `unpaid`/`paid`/`refunded`, who confirmed | `paid` requires `paid_at` |
| `shipments` | Fee, tracking number, shipped time | |
| `order_status_history` | Every status/payment change | |
| `settings` | `settings` and `about` documents (JSONB) | |
| `exchange_rates` | VND-based display rates (VND, THB, USD, LAK) | `rate > 0` |
| `journal`, `faqs` | Content | |
| `audit_logs` | Admin user, action, record id (no request bodies) | |

Money is `NUMERIC(14,2)` (rates `NUMERIC(24,12)`), calculated with Decimal and stored in VND. Timestamps are `timestamptz` (UTC). Deleting a product keeps order history (the reference becomes NULL; names and prices are snapshots).

**Not created** because the application has no use for them yet: `roles` (one role), `addresses` (guest checkout stores the address on the order), `product_variants`, `carts`/`cart_items` (cart is client-side), a separate `inventory` table (stock is on `products`).

## Order rules

- `orders.status`: `pending → assembling → shipped → completed`, or `cancelled`. `cancelled` is final; `completed` can only be cancelled (enforced by a trigger too).
- Payment is separate and only an administrator marks it `paid`. Nothing is marked paid automatically.
- Checkout runs in one transaction: advisory lock on the idempotency key, conditional `stock >= n` updates in a fixed order, prices read from the locked rows, order code from a sequence (codes are unique but may skip numbers). Any failure rolls everything back.
- Cancelling restores stock once, under a row lock.

## Prisma and migrations

- Schema: `backend/prisma/schema.prisma`. SQL: `backend/prisma/migrations/`. CHECK constraints, sequence, trigger and reference rows are at the end of the initial SQL.
- Apply: `npm run db:deploy` (`prisma migrate deploy`). Needs `USAGE` and `CREATE` on the schema only: no superuser, no `CREATEDB`, no shadow database.
- New change, without a shadow database: edit `schema.prisma`, then from `backend/`, against a disposable database that has the current migrations applied:
  `npx prisma migrate diff --from-url "$TEST_DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --script > prisma/migrations/<timestamp>_<name>/migration.sql`, review it, then `npm run db:deploy`.
- Never run `prisma migrate reset` or `prisma db push` against real data.
- Pool size: `DB_POOL_SIZE` (default 10).

## Moving from SQLite

1. Stop the old API so nothing new is written to SQLite.
2. Back up: `sqlite3 data/pishneefo.db ".backup '../backups/sqlite-$(date +%Y%m%d-%H%M%S).db'"` (from `backend/`).
3. `npm run db:deploy`
4. `npm run db:migrate-sqlite` (options: `-- --source <file>`, `-- --verify-only`)
5. Start the new API.

The source is opened read-only. Reruns add only missing rows and never overwrite. Records keep their ids; passwords keep working; sessions are not migrated, so administrators sign in again. The old single status `paid` becomes fulfilment `pending` + payment `paid`; `shipped` and `completed` orders are imported as **unpaid** because SQLite never recorded payment for them.

## Environment

See `backend/.env.example`: `DATABASE_URL` (required), `DB_POOL_SIZE`, `PORT`, `NODE_ENV`, `TRUST_PROXY`, `ORDER_RATE_LIMIT`, `ALLOWED_ORIGINS`, `ALLOW_DESTRUCTIVE_ADMIN`, `BACKUP_DIR`, `SEED_ON_EMPTY`, `TEST_DATABASE_URL`, `DB_PATH` (migration only).

## API

All under `/api`, JSON. Errors: `{ "error": "..." }`.

Public:

| Method and path | Purpose |
| --- | --- |
| `GET /health` | `{ok, database, uptime}`; 503 if the database is down |
| `GET /storefront` | Active products, published journal, FAQ, about, public settings |
| `POST /orders` | `{customer, lines, payCurrency}` + `Idempotency-Key`; 201 new, 200 repeat, 400 invalid, 409 stock |
| `GET /media/:id` | Uploaded photo |
| `GET /auth/status`, `POST /auth/setup`, `POST /auth/login`, `POST /auth/logout` | Session |

Admin session required:

| Method and path | Purpose |
| --- | --- |
| `POST /auth/password` | Change password; signs out other sessions |
| `GET /db` | Everything the admin screens show |
| `POST /products`, `PUT/PATCH/DELETE /products/:id` | Products (`PATCH`: `stock`, `stockDelta`, `active`) |
| `PUT /bracelet-bases/:finishId` | `{stock (null = untracked), active}` |
| `POST /uploads` | Raw image body |
| `PATCH /orders/:id` | `status` (combined), or `fulfillmentStatus`, `paymentStatus`, `trackingNumber`, `internalNote` |
| `/journal`, `/journal/:id`, `/journal/reorder`, `/faq`, `/faq/:id` | Content |
| `PUT /about`, `PUT /settings` | Store content and settings |
| `GET /export`, `POST /import`, `POST /data/reset`, `/data/clear-demo`, `/data/demo-orders` | JSON export and maintenance |

Order responses keep the earlier `status` field and add `fulfillmentStatus`, `paymentStatus`, `trackingNumber`.

## Backup and restore

PostgreSQL tools are in `/Library/PostgreSQL/19/bin` on this Mac. They prompt for the password; do not put it on the command line.

```sh
export PATH="/Library/PostgreSQL/19/bin:$PATH"
pg_dump -h 127.0.0.1 -U pishneefo_user -d pishneefo_db -Fc -f backups/pishneefo-$(date +%Y%m%d-%H%M%S).dump
```

Restore into an **empty** database created by a database administrator, check it, then point `DATABASE_URL` at it:

```sh
pg_restore -h 127.0.0.1 -U pishneefo_user -d <empty_db> --no-owner --exit-on-error <file>.dump
```

Dumps contain customer data: keep them out of Git and copy them off the machine. `GET /export` is a partial JSON copy (no users, history, ledger or uploaded photos); it is not a substitute for `pg_dump`. Import and reset save such a JSON copy to `BACKUP_DIR` first.

## Rolling back to SQLite

The SQLite file is left untouched. To go back:

1. Stop the new API.
2. Extract `backups/source-pre-postgres-<timestamp>.tar.gz` into a new folder, copy `backend/data/pishneefo.db*` into its `backend/data/`, run `npm ci` in both apps, and start them.

Orders and edits made after the switch exist only in PostgreSQL and are not copied back.

## Local development

```sh
cd backend  && npm ci && npm run db:deploy && npm run dev
cd frontend && npm ci && npm run dev        # http://localhost:3000
```

Tests need a disposable database. Each run creates its own schema in it and drops only that schema. For a throwaway local server:

```sh
P=/Library/PostgreSQL/19/bin; D=$(mktemp -d)/pg
$P/initdb -D $D -U test --auth=trust && $P/pg_ctl -D $D -o "-p 55432 -c listen_addresses=127.0.0.1 -c unix_socket_directories=''" -l $D.log start
$P/createdb -h 127.0.0.1 -p 55432 -U test pishneefo_test
export TEST_DATABASE_URL=postgresql://test@127.0.0.1:55432/pishneefo_test
(cd backend && npm test && npm run test:integrity && npm run test:postgres)
(cd frontend && npm run build && npm run test:proxy && npm run test:e2e)
$P/pg_ctl -D $D stop
```

## Production requirements

- Serve `frontend/dist/` and reverse-proxy `/api` on the same HTTPS origin; `npm start` sets `NODE_ENV=production` (Secure cookies).
- Set `TRUST_PROXY` to the real number of proxies. With no proxy set it to `0`, otherwise clients can spoof their IP and bypass rate limits.
- PostgreSQL must not be reachable from the public internet; use a dedicated non-superuser role and TLS (`sslmode=require`) if it is on another host.
- Schedule `pg_dump` and test restores.
- Run one API process: the order rate limit is kept in memory.

## Known limitations

- Cash on delivery only; no payment gateway.
- Bracelet base stock is untracked until a number is entered in Settings.
- The About text is stored and editable, but the storefront currently has no About page (it was removed in an earlier commit).
- Capacity has only been probed with a few hundred concurrent local requests (`node tests/load-test.mjs`); no claim is made about thousands of concurrent users.
