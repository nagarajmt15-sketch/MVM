# Business Rules (Server + Client)

1. **Integer Minor Units:** All server-side calculations (`server/src/utils/money.js`) compute in integer `paise` (`BIGINT`) with explicit `tax_pct` and `tax_rule_version` (`2026-v1`).
2. **Zero Default Passwords:** No universal default password exists. First-run setup requires `SETUP_BOOTSTRAP_TOKEN` and 4 unique administrator accounts with `>=10`-character passwords hashed via `crypto.scryptSync`.
3. **Atomic Quotation Conversion:** `POST /api/quotations/:id/convert` locks the quotation (`FOR UPDATE`), creates `bookings` + `events` + optional advance `payments`, and returns idempotently if already converted.
4. **Package & Quote Snapshots:** Editing a package appends a new `package_versions` row (`current_version + 1`); quotations and bookings retain their original `package_version_number` and `quotation_versions` snapshots.
5. **Freelancer Overlap Prevention:** `assignFreelancer()` locks the freelancer row, checks `Inactive` status, blackout ranges, and active assignments, and PostgreSQL enforces a `btree_gist` `EXCLUDE` constraint on `(freelancer_id, daterange(start_date, end_date, '[]'))`.
6. **Duplicate Payment Prevention:** Rejects duplicate `transaction_ref` (case-insensitive unique partial index) and identical `(event_id, amount_paise, method, payment_date)` entries; validates `amount_paise <= remaining_balance`.
7. **Photo Original Immutability & QC Gate:** Original filename and storage path are unique per event (`UNIQUE` constraints); `addPhotoVersion()` rejects overwriting v1; final delivery (`deliverables`) requires `qc_status = 'Approved'`.
8. **Archive Eligibility:** An event is archive-eligible only when `events.status = 'Completed'`, no invoices remain `Issued`/`Partially Paid`, and at least one deliverable is `Delivered`.
9. **Safe `localStorage` Migration:** Never deletes `mvm_studio_state_v1`, downloads a JSON backup first in the UI, prevents duplicate re-imports via `migration_imports.source_hash` + `external_ref`, and returns an `imported / skipped / rejected` summary.
10. **No Silent Fallback:** In Online API mode, network/server/`401` errors surface explicitly to the user rather than writing silently to `localStorage`.
