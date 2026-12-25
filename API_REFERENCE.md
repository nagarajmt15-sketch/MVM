# API Reference (Phase 7 Backend + Client API)

All REST responses follow `{ ok: true, data, meta? }` or `{ ok: false, error: { code, message, details? } }`.
Protected routes require an HTTP-only session cookie (`mvm_sid` by default) and server-side RBAC permission checks.

## Health & Auth
- `GET /api/health` — Public. Returns `200` (`database: "connected"`) or `503` (`database: "unavailable"`).
- `GET /api/auth/setup-status` — Returns `{ initialized, adminCount, requiredAdmins: 4, roles }`.
- `POST /api/auth/setup-admins` — First-run 4-admin creation (`setupToken`, `admins[4]`).
- `POST /api/auth/login` — Email/password login; sets HTTP-only cookie.
- `POST /api/auth/logout` — Revokes session and clears cookie.
- `GET /api/auth/me` — Returns current authenticated admin + permissions.
- `POST /api/auth/change-password` — Verifies current password, updates hash, revokes active sessions.

## Admin & CRM Modules (Pagination: `?page=1&limit=25&search=...`)
- `/api/users` (`users.manage`): `GET /`, `PATCH /:id/status`, `PATCH /:id/role`
- `/api/clients` (`clients.read`/`write`): `GET /`, `GET /:id`, `POST /`, `PATCH /:id`, `DELETE /:id`
- `/api/enquiries` (`enquiries.read`/`write`): `GET /`, `POST /`, `PATCH /:id`
- `/api/packages` (`packages.read`/`write`): `GET /`, `POST /`, `POST /:id/versions`
- `/api/quotations` (`quotations.read`/`write`): `GET /`, `POST /`, `POST /:id/revise`, `PATCH /:id/status`, `POST /:id/convert` (`bookings.write`, atomic & idempotent)
- `/api/bookings` (`bookings.read`): `GET /`
- `/api/events` (`events.read`/`write`): `GET /`, `POST /`, `PATCH /:id`

## Partners, Finance, Photos, Coupons, Communication, Archive & Migration
- `/api/freelancers`: `GET /`, `POST /`, `POST /:id/availability`, `POST /:id/assignments`, `POST /assignments/:assignmentId/complete`
- `/api/editors`: `GET /`, `POST /`, `POST /:id/assignments`
- `/api/vendors`: `GET /`, `POST /`, `POST /:id/orders`
- `/api/invoices`: `GET /`, `POST /`
- `/api/payments`: `GET /`, `POST /` (duplicate-protected, atomic invoice sync)
- `/api/expenses`: `GET /`, `POST /`, `DELETE /:id`
- `/api/photos`: `GET /`, `POST /assets`, `POST /assets/:id/versions`, `POST /events/:eventId/selections`, `POST /events/:eventId/workflow`
- `/api/coupons`: `GET /`, `POST /`, `POST /validate`
- `/api/communication`: `GET /logs`, `PUT /preferences/:clientId`
- `/api/archive`: `GET /events/:eventId/eligibility`, `POST /events/:eventId`
- `/api/reports`: `GET /summary`
- `/api/migrate/local-storage`: `POST /` (`migrate.import`)
