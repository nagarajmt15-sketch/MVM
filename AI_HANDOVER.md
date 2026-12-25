# AI Handover Guide (Post-Phase 7)

## Current State
- **Frontend (`index.html`, `style.css`, `core.js`, `script.js`):** Existing UI preserved. Supports explicit **Offline Demo Mode (`localStorage`)** and **Online API Mode (`MVM.api` + `MVM.runtime`)** with header mode indicator (`#modeBtn`), 4-admin setup/login modal, session expiry handling, and `localStorage` → server migration button in **Settings**.
- **Backend (`server/`):** Express `4.21.2` + `pg` `8.13.3` architecture implemented with 41-table PostgreSQL migrations, `IDataRepository` + `PostgresDataRepository`, `scrypt` + HTTP-only cookie sessions, RBAC permissions, integer `paise` currency math, 20 route modules, and 2 test suites.

## Critical Truthfulness Note
- **PostgreSQL is NOT installed on the current audit machine.** `api-unit.test.js` (5 tests) and the frontend `regression.js` (36 tests) passed, while `postgres.db.test.js` skipped cleanly because no PostgreSQL instance is running on `127.0.0.1:5432`.
- **First command for the next developer/agent:** Provision PostgreSQL 16, create `.env`, run `npm run migrate`, and run `npm test` to execute the 20-case live DB integration suite!
