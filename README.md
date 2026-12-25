# MVM Studio – ERP + CRM (Phase 7 Backend + Existing Frontend)

MVM Studio combines the preserved zero-build vanilla HTML/CSS/JS frontend (`index.html`, `style.css`, `core.js`, `script.js`) with a modular Node.js + Express + PostgreSQL backend (`server/`).

> **Honest Phase 7 Status:**
> - **Implemented:** Express server, REST APIs, `IDataRepository` + `PostgresDataRepository`, normalized PostgreSQL SQL migrations (`001_initial_schema.sql`, `002_seed_roles_permissions.sql`), 4-administrator setup/auth (`scrypt` + HTTP-only cookies + RBAC), integer minor-unit (`paise`) finance services, `localStorage` → PostgreSQL import service, provider-independent adapter interfaces, Docker Compose config, frontend API mode + explicit Offline Demo Mode, and automated unit/HTTP tests.
> - **Not executed locally:** Live PostgreSQL execution (migrations, 20-case DB integration test suite) could **not** run on this machine because neither PostgreSQL nor Docker is installed locally (`127.0.0.1:5432` closed). Therefore Phase 7 DB acceptance criteria remain **pending verification against a live PostgreSQL instance**.

## Quick Start
1. Copy `.env.example` to `.env` and set `DATABASE_URL` and `SESSION_SECRET`.
2. Start PostgreSQL (via `docker compose up -d` or native PostgreSQL 16).
3. Install & migrate: `npm install && npm run migrate`.
4. Start server: `npm start` and open `http://127.0.0.1:3000`.
5. Use the one-time `SETUP_BOOTSTRAP_TOKEN` printed in server logs (or set in `.env`) to create the 4 administrator accounts via UI or `POST /api/auth/setup-admins`.
6. Offline demo mode (`file://` or explicit switch in header `#modeBtn`) continues to work via `localStorage` (`mvm_studio_state_v1`).
