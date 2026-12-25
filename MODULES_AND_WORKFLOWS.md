# Modules and Workflows (Actual Implementation)

All persistence below is **browser `localStorage` only**. There is **no backend or database**.

## Sidebar Modules (`core.js` `NAV_ITEMS`, lines 13–38)
24 sidebar items exist: `Dashboard`, `Customers`, `Enquiries`, `Quotations`, `Packages`, `Events & Bookings`, `Calendar`, `Crew Management`, `Equipment Inventory`, `Equipment Checklist`, `Photo Management`, `Album Management`, `Video Editing`, `Graphic Design`, `Task Management`, `Payments & Invoices`, `Expenses`, `Reports & Analytics`, `Customer Portal`, `Staff Management`, `Freelancers`, `Editors`, `Vendors`, `Settings`.

## Audit Status by Requested Module

| Module | Status | UI / CRUD / Notes |
|---|---|---|
| Dashboard | PARTIALLY IMPLEMENTED | Live KPIs, live event-count bar chart (`Aug 2026–Mar 2027` window), upcoming events, task counts, activity log. No backend/DB. |
| Clients / CRM (`Customers` + `Enquiries`) | PARTIALLY IMPLEMENTED | Full client-side CRUD, search, payment filter, CRM timeline modal, linked-event delete protection, Enquiries CRUD & conversion. No backend/DB/auth. |
| Packages | PARTIALLY IMPLEMENTED | Client-side CRUD, `version` increment + `history` archive on edit, active/inactive toggle. No backend/DB. |
| Bookings | PARTIALLY IMPLEMENTED | Created automatically from events or quotation conversion (`BK-YYYY-NNN`), status updates (`Confirmed`/`Tentative`/`Completed`/`Cancelled`). No standalone Bookings page (combined inside `Events & Bookings`). |
| Events | PARTIALLY IMPLEMENTED | Full client-side CRUD inside `Events & Bookings`, multi-date support, Calendar Month/Agenda toggle, Crew/Checklist jump links, cascade void/cancel on delete. |
| Freelancers | PARTIALLY IMPLEMENTED | Profiles, blackout dates, multi-day overlap conflict check, override checkbox, event assignment, completion, duplicate-safe payouts & history. No backend/DB/login. |
| Editors and Teams | PARTIALLY IMPLEMENTED | `Editors` (external partners), `Staff Management` (internal staff), `Crew Management` (drag/drop assignment). **Gap:** no "team/group" entity or editor-specific revision/file-handover workflow. |
| Vendors | PARTIALLY IMPLEMENTED | Same shared `services.partners` engine as Freelancers/Editors with profiles, blackouts, assignments, agreed rates, completion, payouts. |
| Quotations | PARTIALLY IMPLEMENTED | Create (with package version snapshot), revise (history preserved), status workflow, PDF export, convert to booking. **Gap:** revise modal edits discount/tax/notes only, not individual line items. |
| Invoices and Payments | PARTIALLY IMPLEMENTED | `INV-YYYY-NNN` invoices (inheriting quote items/discount/tax), auto-status sync, payment ledger, duplicate payment & UTR blocking, PDF export. **Gap:** no real payment gateway, no partial refund/credit-note flow, no void-invoice UI button. |
| Photo Management | PARTIALLY IMPLEMENTED | **Metadata only** — no real file upload/binary storage. Stores RAW/JPG/DNG/TIFF metadata, locks original v1, appends v2+ versions, client selection versions, editor assignment, QC gate, simulated delivery URL. |
| Coupons | NOT IMPLEMENTED | Zero models, services, UI screens, or discount code logic. |
| Communication | NOT IMPLEMENTED | Zero WhatsApp, SMS, email sending, templates, inbox, or notification log. |
| Finance | PARTIALLY IMPLEMENTED | Live summary (`totalReceived`, `totalOutstanding`, `totalExpenses`, `totalPartnerPayouts`, `netCashflow`) in `Payments & Invoices` + `Expenses` CRUD. **Gap:** no per-event P&L view, no tax/GST reports, no accounting export (CSV/Excel). |
| Archive and Backup | PARTIALLY IMPLEMENTED | Manual **JSON Export / Import** and **Reset Demo Data** exist in `Settings`. **Gap:** no Event Closure, Project Archive state, Retention policy, or automated scheduled backups. |
| Reports | PARTIALLY IMPLEMENTED | 4 KPI cards + real staff workload bar list. **Gap:** no date-range filter, no per-event profitability report, no CSV/PDF report export. |
| Settings | PARTIALLY IMPLEMENTED | Studio name/phone/address save + validation + Backup/Restore/Reset. **Gap:** email & GST fields exist in model (`core.js` line 542–544) but are not exposed in the Settings form; no user/role/notification settings. |

## Core Business Workflows

- **A. Client → Enquiry → Quotation → Acceptance → Booking → Event:** Works client-side end-to-end with shared IDs. *Missing:* backend persistence, e-signature/client portal acceptance, real email sending.
- **B. Package → Package Version → Quotation → Booking:** Works client-side (`packages.update()` archives old versions; quotes/bookings/events preserve snapshot `packageVersion`). *Missing:* UI to browse/clone a historical package version directly when creating a quote.
- **C. Event → Freelancer Availability → Assignment → Work Completion → Payment:** Works client-side with date-range overlap + blackout + inactive checks and duplicate-safe payouts. *Missing:* freelancer self-service portal, automated reminders, backend transaction locking.
- **D. Event → Editor Assignment → File Handover → Editing → Revision → Approval:** **Partially implemented.** Editor assignment and QC `Approved`/`Revision Required` exist in `Photo Management`, and `Video Editing` has inline status selects. *Missing:* explicit file handover checklist/links, multi-round revision log with comments per file, client approval sync for video/photo.
- **E. Event → RAW/JPG Import → Client Selection → Editing → Final Delivery:** **Simulated at storage layer.** Metadata registration, immutable original guard, versioned selections, and QC-gated delivery work in JS state. *Missing:* actual binary file upload/import, EXIF parsing, thumbnails, cloud gallery delivery.
- **F. Booking → Invoice → Advance → Additional Payments → Final Balance:** Works client-side with auto-status (`Issued`/`Partially Paid`/`Paid`), duplicate payment/UTR protection, and PDF export. *Missing:* online payment gateway, receipts, GST invoice breakdown (CGST/SGST/IGST), refunds/credit notes.
- **G. Event Expenses → Freelancer Payments → Vendor Payments → Profitability:** **Partially implemented.** Expenses, partner payouts, and global `netCashflow` work. *Missing:* per-event profitability table/breakdown (revenue minus event expenses minus event-linked partner payouts).
- **H. Event Completion → Project Closure → Archive → Retention:** **NOT IMPLEMENTED.** Bookings have a `Completed` status option, but there is no project closure checklist, archive state/view, soft-delete trash, or retention schedule.
