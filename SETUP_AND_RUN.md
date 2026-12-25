# Setup and Run

## Prerequisites
- **Node.js** `>=20` (tested on `v24.14.1`) & `npm`
- **PostgreSQL 16** (via Docker Desktop or native PostgreSQL installer — *not pre-installed on the current audit host*)

## 1. Install Dependencies
```powershell
npm install
```

## 2. Configure Environment
Copy `.env.example` to `.env` and fill in strong local passwords/secrets:
```powershell
Copy-Item .env.example .env
```
Ensure `DATABASE_URL` (e.g. `postgresql://mvm_app:YOUR_PW@127.0.0.1:5432/mvm_studio`) and `TEST_DATABASE_URL` point to separate databases.

## 3. Start PostgreSQL
### Option A: Docker Compose
```powershell
docker compose up -d
```
### Option B: Native Windows PostgreSQL 16
1. Install PostgreSQL 16 (with `psql` and `pgcrypto`/`btree_gist` included in standard contrib).
2. Create role & databases:
```sql
CREATE USER mvm_app WITH PASSWORD 'YOUR_LOCAL_DB_PASSWORD';
CREATE DATABASE mvm_studio OWNER mvm_app;
CREATE DATABASE mvm_studio_test OWNER mvm_app;
```

## 4. Run Database Migrations
```powershell
npm run migrate
npm run migrate:status
```

## 5. Start Backend Server
```powershell
npm start
```
- Health check: `GET http://127.0.0.1:3000/api/health`
- Frontend UI: `http://127.0.0.1:3000/`
- On first startup with 0 admins, copy the one-time `setupToken` logged by the server (or use `SETUP_BOOTSTRAP_TOKEN` from `.env`) and create the **4 administrators** via the UI modal or `node server/src/scripts/setup-admins.js <admins.json>`.

## 6. Run Tests
```powershell
npm run lint:syntax
npm test
```
Set `TEST_DATABASE_URL` in `.env` against an isolated test DB to run the full 20-case PostgreSQL integration suite (`npm run test:db`).

## Offline Demo Mode
Opening `index.html` via `file://` or switching via the header `#modeBtn` runs the standalone `localStorage` demo mode without PostgreSQL.
