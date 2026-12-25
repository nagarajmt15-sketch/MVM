# Project Architecture (Phase 7 Actual Code)

## Technology Stack
- **Frontend:** Vanilla HTML5/CSS3/JS (`index.html`, `style.css`, `core.js`, `script.js`) + CDN Google Fonts & `jsPDF`.
- **Backend:** Node.js (`>=20`, tested on `v24.14.1`), Express `4.21.2`, `pg` `8.13.3`, `helmet` `8.0.0`, `cookie-parser` `1.4.7`, `dotenv` `16.4.7`.
- **Database Target:** PostgreSQL 16 (`pgcrypto` + `btree_gist` extensions) via SQL migrations in `server/migrations/`.
- **Auth & Crypto:** Built-in `node:crypto` (`scrypt` password hashing, `timingSafeEqual`, SHA-256 hashed HTTP-only cookie tokens in `user_sessions`).

## Directory Structure
- `index.html`, `style.css`, `core.js`, `script.js` — Preserved frontend SPA with `MVM.api` & `MVM.runtime` (`'api'` vs `'demo'` mode).
- `package.json`, `.env.example`, `.gitignore`, `docker-compose.yml` — Dependencies, scripts, safe env template, local Postgres container.
- `server/migrations/` — `001_initial_schema.sql`, `002_seed_roles_permissions.sql`.
- `server/src/config/env.js` — Environment configuration.
- `server/src/db/` — `pool.js` (`pg.Pool`, `withTransaction`, `pingDb`, `closePool`), `migrate.js`.
- `server/src/repositories/` — `IDataRepository.js`, `PostgresDataRepository.js` (whitelisted, parameterized SQL).
- `server/src/middleware/` — `auth.js` (`requireAuth`, `requirePermission`), `errorHandler.js` (maps PG `23505`/`23P01`/`23503`).
- `server/src/services/` — `auditService.js`, `authService.js`, `crmService.js`, `partnerService.js`, `financeService.js`, `operationsService.js`, `migrationService.js`.
- `server/src/modules/*/routes.js` — 20 modular Express routers (`auth`, `users`, `clients`, `enquiries`, `packages`, `quotations`, `bookings`, `events`, `freelancers`, `editors`, `vendors`, `invoices`, `payments`, `expenses`, `photos`, `coupons`, `communication`, `archive`, `reports`, `migrate`).
- `server/src/integrations/` — Cloud-independent adapter interfaces (`IObjectStorage`, `IEmailProvider`, `IMessagingProvider`, `IPaymentGateway`, `IBackupService`).
- `server/src/utils/` — `crypto.js`, `errors.js`, `logger.js`, `money.js`, `response.js`, `validate.js`.
- `server/src/scripts/setup-admins.js` — CLI 4-admin bootstrap helper.
- `server/tests/` — `api-unit.test.js` (runs standalone), `postgres.db.test.js` (requires `TEST_DATABASE_URL`).
