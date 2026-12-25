# Database Schema (PostgreSQL Migrations)

Defined in `server/migrations/001_initial_schema.sql` and seeded by `server/migrations/002_seed_roles_permissions.sql`.
All financial columns use `BIGINT` minor currency units (`paise = INR * 100`). Soft deletion uses `deleted_at TIMESTAMPTZ`.

## Implemented Tables (41 tables + `schema_migrations`)
- **Auth & RBAC:** `roles`, `permissions`, `role_permissions`, `administrators` (no default passwords; `password_hash`, `is_active`, `job_title`, `responsibilities`), `user_sessions` (`token_hash` SHA-256, `expires_at`, `revoked_at`).
- **CRM & Versioning:** `clients`, `enquiries`, `packages`, `package_versions` (`UNIQUE (package_id, version_number)`), `package_items`, `quotations`, `quotation_versions` (`UNIQUE (quotation_id, revision_number)`), `quotation_items`, `bookings` (`quotation_id UNIQUE`), `events` (`booking_id UNIQUE`).
- **Partners & Conflict Constraints:** `freelancers`, `freelancer_skills`, `freelancer_availability`, `freelancer_assignments` (enforces `EXCLUDE USING gist (freelancer_id WITH =, daterange(start_date, end_date, '[]') WITH &&) WHERE (status IN ('Assigned','In Progress') AND deleted_at IS NULL)`), `editors`, `editor_assignments`, `vendors`, `vendor_orders`.
- **Finance & Coupons:** `coupons`, `coupon_redemptions`, `invoices` (`tax_pct`, `tax_rule_version`, `currency`), `invoice_items`, `payments` (unique case-insensitive `transaction_ref` partial index), `expenses`.
- **Photos & Delivery:** `photo_assets` (`UNIQUE (event_id, original_filename)` and `UNIQUE (event_id, storage_path)`), `photo_selections` (`UNIQUE (event_id, version_number)`), `editing_tasks`, `deliverables`.
- **Operations & Governance:** `communication_preferences`, `communication_logs`, `activity_logs`, `archive_jobs`, `backup_jobs`, `migration_imports` (`source_hash UNIQUE` for idempotent `localStorage` import).

## Client-Side Offline Mode Schema
Offline demo mode continues to use `localStorage` key `mvm_studio_state_v1` (`SCHEMA_VERSION = 4` in `core.js`).
