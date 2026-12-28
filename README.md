# Pishneefo 2049

Two independent applications. Requires Node.js >=20 (use a current Node LTS) and npm. UI, `/api` endpoint names, payloads, and authentication are preserved.

## Local development

In terminal 1:

```sh
cd backend
npm ci
npm run dev
```

In terminal 2:

```sh
cd frontend
npm ci
npm run dev
```

Open http://localhost:3000. The API health check is http://localhost:4000/api/health. Frontend requests remain relative `/api/...`; Vite proxies them to the API and forwards session cookies. First admin setup remains in the existing admin screen.

Frontend: `npm run build`, `npm run lint`, `npm run preview`. Backend: `npm start` for production. Each application has its own manifest and lockfile; neither uses a workspace or a root dependency install.

## Configuration

See each application's `.env.example`. Vite loads `frontend/.env`; the backend loads `backend/.env` itself.

## Production

Build and deploy `frontend/dist/` to a static web server. Route `/api` on the same public HTTPS origin to the backend and serve frontend routes with an index.html fallback. The backend is API-only and never serves frontend files. Keep HTTPS and forwarded protocol headers configured so the existing production Secure cookies work. Set TRUST_PROXY to the correct number of trusted proxy hops. No cross-origin cookie or CORS change is needed for this same-origin arrangement.

## Tests

Tests need a disposable PostgreSQL database in `TEST_DATABASE_URL` (see [docs/DATABASE.md](docs/DATABASE.md#local-development)); they never use `DATABASE_URL`.

```sh
cd backend
npm test && npm run test:integrity && npm run test:postgres
cd ../frontend
npx playwright install chromium
npm run test:e2e
```

The API test uses Bash and curl (on Windows use Git Bash/WSL). The runners start isolated servers on free ports.

Historical ADMIN.md and LEGACY_BACKEND.md are retained for feature reference. Their old combined-project launch/deployment instructions are superseded by these READMEs.

Proxy regression without a browser: run `npm run test:proxy` in frontend/ (requires both apps installed, Bash, and curl).

## Database

The backend runs on PostgreSQL through Prisma. Set `DATABASE_URL` in `backend/.env`, run `npm run db:deploy` in `backend/`, and (once) `npm run db:migrate-sqlite` to bring over the old SQLite data. Schema, API, order rules, tests, backup, rollback and deployment are in [docs/DATABASE.md](docs/DATABASE.md).
