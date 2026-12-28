# Verification

## PostgreSQL migration (2026-12-28, Node 20.20.2, PostgreSQL 19, throwaway local cluster)

- `npm test`: 56 API checks, plus production cookie checks.
- `npm run test:integrity`: 14 checks. `npm run test:postgres`: 17 checks.
- `npm run test:proxy`: the 56 API checks through the Vite proxy.
- `npm run test:e2e`: admin, backend-UI, storefront (14) and Admin Studio (9) browser suites.
- `npm run build` (TypeScript + Vite) passed.
- Migrations and SQLite data migration under a non-superuser role with only USAGE/CREATE on the schema; `pg_dump` / `pg_restore` rehearsal.

The application database `pishneefo_db` was not used by these runs.

## Earlier (SQLite version)

- Frontend: `npm run build` passed (TypeScript and Vite production build).
- Backend: 56 existing API checks passed against an isolated SQLite database.
- Vite proxy: the same 56 API checks passed through `/api`, including session-cookie login/logout, password changes, CRUD, validation, and import/export.
- Production: backend starts without a frontend build; `/`, `/admin`, and `/assets/test.js` return 404. Health endpoint succeeds. Production cookies retain HttpOnly, Secure, and SameSite=Strict.
- All files under the original src/ and backend routes.js, auth.js, and seed-data.js are byte-for-byte preserved.
- Separate manifests and lockfiles contain the respective application dependencies. No root install or shared runtime package is required.
- Browser suites were relocated and made portable (configurable browser executable, automatic screenshot directories, isolated runner). They were not executed in this environment because the Chromium download returned an invalid archive. Run `npx playwright install chromium` and `npm run test:e2e` in frontend/ on a machine with browser-download access. The legacy browser scripts primarily print diagnostic results; inspect those results as well as the exit code.

Checked with Node 24.19.0. The package engines retain Node >=20; use a current supported Node LTS for installation of native better-sqlite3 dependencies.
