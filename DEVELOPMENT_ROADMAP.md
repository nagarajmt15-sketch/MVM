# Development Roadmap

## Immediate Gate (Complete Phase 7 Verification)
1. Start PostgreSQL 16 (`docker compose up -d` or native PostgreSQL).
2. Create `.env` from `.env.example` with `DATABASE_URL` and `TEST_DATABASE_URL`.
3. Run `npm run migrate` and `npm test` to verify all 20 PostgreSQL integration cases pass against a live database.
4. Start `npm start`, complete 4-admin first-run setup in Chrome, and test `localStorage` → PostgreSQL migration + browser refresh across sessions.

## Phase 8: Remaining Frontend ↔ API Wiring & New ERP Screens
- Add PostgreSQL tables/endpoints for `staff`, `equipment`, `equipment_checklists`, `albums`, `videos`, `designs`, `tasks`, and `studio_settings`, and wire remaining frontend modals to APIs.
- Add UI screens for **Coupons**, **Communication Logs/Preferences**, and **Archive & Retention**.

## Phase 9: Real Object Storage & Cloud Adapters
- Implement concrete `IObjectStorage` (S3-compatible) for binary RAW/JPG uploads, presigned URLs, and thumbnails.
- Connect `IEmailProvider`, `IMessagingProvider`, `IPaymentGateway`, and automated `IBackupService` via environment configuration.
