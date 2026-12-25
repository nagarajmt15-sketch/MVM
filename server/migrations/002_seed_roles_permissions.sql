-- MVM Studio — Seed Configurable Roles & Permissions

INSERT INTO roles (slug, name, description, responsibilities) VALUES
  ('super_admin', 'Studio Owner / Super Admin', 'Full access to all studio modules, user administration, finance, backups, and settings', '["Governance","User Management","Finance Approval","Archive & Backup"]'::jsonb),
  ('studio_manager', 'CRM & Bookings Manager', 'Manages clients, enquiries, packages, quotations, bookings, events, coupons, and communication', '["Clients","Enquiries","Quotations","Bookings","Events","Coupons"]'::jsonb),
  ('production_lead', 'Production & Post Lead', 'Manages freelancers, editors, vendors, crew schedules, and photo/video delivery pipelines', '["Freelancers","Editors","Vendors","Photos","Quality Control"]'::jsonb),
  ('finance_lead', 'Accounts & Finance Lead', 'Manages invoices, client payments, partner payouts, expenses, and financial reports', '["Invoices","Payments","Expenses","Reports"]'::jsonb)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO permissions (code, description) VALUES
  ('clients.read', 'View clients'),
  ('clients.write', 'Create/edit/delete clients'),
  ('enquiries.read', 'View enquiries'),
  ('enquiries.write', 'Create/edit enquiries'),
  ('packages.read', 'View packages and versions'),
  ('packages.write', 'Create/version packages'),
  ('quotations.read', 'View quotations'),
  ('quotations.write', 'Create/revise/accept quotations'),
  ('bookings.read', 'View bookings'),
  ('bookings.write', 'Create/manage bookings'),
  ('events.read', 'View events'),
  ('events.write', 'Create/manage events'),
  ('freelancers.read', 'View freelancers'),
  ('freelancers.write', 'Manage freelancers and assignments'),
  ('editors.read', 'View editors'),
  ('editors.write', 'Manage editors and assignments'),
  ('vendors.read', 'View vendors'),
  ('vendors.write', 'Manage vendors and orders'),
  ('invoices.read', 'View invoices'),
  ('invoices.write', 'Issue/void invoices'),
  ('payments.read', 'View payments'),
  ('payments.write', 'Record payments and payouts'),
  ('expenses.read', 'View expenses'),
  ('expenses.write', 'Record/delete expenses'),
  ('photos.read', 'View photo assets and workflows'),
  ('photos.write', 'Register assets, versions, selections, QC, delivery'),
  ('coupons.read', 'View coupons'),
  ('coupons.write', 'Create/manage/redeem coupons'),
  ('communication.read', 'View communication preferences and logs'),
  ('communication.write', 'Update communication preferences and log messages'),
  ('archive.read', 'View archive and backup jobs'),
  ('archive.write', 'Run archive eligibility and backup jobs'),
  ('reports.read', 'View financial and operational reports'),
  ('users.manage', 'Create, activate/deactivate, and configure administrator roles'),
  ('migrate.import', 'Import localStorage mvm_studio_state_v1 data')
ON CONFLICT (code) DO NOTHING;

-- Super Admin gets all permissions
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p WHERE r.slug = 'super_admin'
ON CONFLICT DO NOTHING;

-- Studio Manager
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN (
  'clients.read','clients.write','enquiries.read','enquiries.write','packages.read','packages.write',
  'quotations.read','quotations.write','bookings.read','bookings.write','events.read','events.write',
  'coupons.read','coupons.write','communication.read','communication.write','reports.read',
  'freelancers.read','editors.read','vendors.read','invoices.read','payments.read','photos.read'
) WHERE r.slug = 'studio_manager'
ON CONFLICT DO NOTHING;

-- Production Lead
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN (
  'clients.read','bookings.read','events.read','events.write',
  'freelancers.read','freelancers.write','editors.read','editors.write','vendors.read','vendors.write',
  'photos.read','photos.write','archive.read','archive.write','reports.read'
) WHERE r.slug = 'production_lead'
ON CONFLICT DO NOTHING;

-- Finance Lead
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN (
  'clients.read','quotations.read','bookings.read','events.read',
  'invoices.read','invoices.write','payments.read','payments.write','expenses.read','expenses.write',
  'coupons.read','freelancers.read','editors.read','vendors.read','reports.read','archive.read'
) WHERE r.slug = 'finance_lead'
ON CONFLICT DO NOTHING;
