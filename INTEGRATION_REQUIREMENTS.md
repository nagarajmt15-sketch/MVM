# Integration Requirements (Cloud-Independent)

## Implemented Interfaces (`server/src/repositories/` & `server/src/integrations/`)
- **`IDataRepository` + `PostgresDataRepository`**: Implemented with parameterized `pg` queries and whitelisted tables/columns. Independent of AWS RDS, Supabase, Azure Postgres, or local PostgreSQL.
- **Unconfigured Provider Adapters (`server/src/integrations/`):**
  - `IObjectStorage.js` (configured via `STORAGE_PROVIDER`, `STORAGE_LOCAL_DIR`)
  - `IEmailProvider.js` (configured via `EMAIL_PROVIDER`, `EMAIL_FROM`)
  - `IMessagingProvider.js` (configured via `MESSAGING_PROVIDER` for WhatsApp/SMS)
  - `IPaymentGateway.js` (configured via `PAYMENT_GATEWAY`)
  - `IBackupService.js` (configured via `BACKUP_PROVIDER`)

No external cloud SDKs (AWS, Firebase, Supabase, Azure) or paid credentials are connected or committed.
