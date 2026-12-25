'use strict';

/**
 * Full 20-case PostgreSQL integration test suite.
 * Requires an isolated TEST_DATABASE_URL (never run against production data).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const env = require('../src/config/env');
const { createPool, setPool, closePool, pingDb, withTransaction } = require('../src/db/pool');
const { runMigrations } = require('../src/db/migrate');
const { createApp } = require('../src/app');
const { getOrCreateSetupToken } = require('../src/services/authService');

const dbUrl = process.env.TEST_DATABASE_URL || env.testDatabaseUrl;

async function canConnect() {
  if (!dbUrl) return false;
  const p = createPool(dbUrl);
  setPool(p);
  const ping = await pingDb();
  if (!ping.connected) {
    await closePool();
    return false;
  }
  return true;
}

test('PostgreSQL 20-case end-to-end integration suite', async t => {
  const ready = await canConnect();
  if (!ready) {
    t.skip('PostgreSQL TEST_DATABASE_URL is not configured or PostgreSQL is not running.');
    return;
  }

  await runMigrations();
  // Reset test DB tables cleanly (isolated test DB only)
  await withTransaction(async client => {
    await client.query(`
      TRUNCATE TABLE
        migration_imports, activity_logs, backup_jobs, archive_jobs,
        communication_logs, communication_preferences, deliverables, editing_tasks,
        photo_selections, photo_assets, expenses, payments, coupon_redemptions,
        invoice_items, invoices, coupons, vendor_orders, vendors,
        editor_assignments, editors, freelancer_assignments, freelancer_availability,
        freelancer_skills, freelancers, events, bookings, quotation_items,
        quotation_versions, quotations, package_items, package_versions, packages,
        enquiries, clients, user_sessions, administrators
      RESTART IDENTITY CASCADE
    `);
  });

  const app = createApp();
  const server = http.createServer(app);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const req = async (path, { method = 'GET', body, cookie = '' } = {}) => {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(cookie ? { cookie } : {})
      },
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    const setCookie = res.headers.get('set-cookie') || '';
    const json = await res.json().catch(() => ({}));
    return { status: res.status, json, setCookie: setCookie.split(';')[0] };
  };

  try {
    // 1. Database connection via /api/health
    const h = await req('/api/health');
    assert.equal(h.status, 200);
    assert.equal(h.json.data.database, 'connected');

    // 2. Administrator setup (4 unique accounts)
    const token = getOrCreateSetupToken();
    const setup = await req('/api/auth/setup-admins', {
      method: 'POST',
      body: {
        setupToken: token,
        admins: [
          { fullName: 'Owner One', email: 'owner@mvm.test', password: 'OwnerStrong#2026', roleSlug: 'super_admin' },
          { fullName: 'Manager Two', email: 'mgr@mvm.test', password: 'ManagerStrong#2026', roleSlug: 'studio_manager' },
          { fullName: 'Prod Three', email: 'prod@mvm.test', password: 'ProdStrong#2026', roleSlug: 'production_lead' },
          { fullName: 'Finance Four', email: 'fin@mvm.test', password: 'FinanceStrong#2026', roleSlug: 'finance_lead' }
        ]
      }
    });
    assert.equal(setup.status, 201);
    assert.equal(setup.json.data.admins.length, 4);

    // 20. Unauthorized API access
    const unauth = await req('/api/clients');
    assert.equal(unauth.status, 401);

    // 5. Invalid authentication
    const badLogin = await req('/api/auth/login', {
      method: 'POST',
      body: { email: 'owner@mvm.test', password: 'WrongPassword123' }
    });
    assert.equal(badLogin.status, 401);

    // 3. Login (Owner & Finance)
    const ownerLogin = await req('/api/auth/login', {
      method: 'POST',
      body: { email: 'owner@mvm.test', password: 'OwnerStrong#2026' }
    });
    assert.equal(ownerLogin.status, 200);
    const ownerCookie = ownerLogin.setCookie;

    const finLogin = await req('/api/auth/login', {
      method: 'POST',
      body: { email: 'fin@mvm.test', password: 'FinanceStrong#2026' }
    });
    const finCookie = finLogin.setCookie;

    // 6. Permission denial (Finance cannot create clients or manage users)
    const denied = await req('/api/clients', {
      method: 'POST',
      cookie: finCookie,
      body: { name: 'Blocked Client', phone: '9843011122' }
    });
    assert.equal(denied.status, 403);

    // 7 & 8. Client creation & update
    const cCreate = await req('/api/clients', {
      method: 'POST',
      cookie: ownerCookie,
      body: { name: 'Arun Test', phone: '9843012345', email: 'arun@test.in', eventType: 'Wedding', bookingDate: '2027-03-10' }
    });
    assert.equal(cCreate.status, 201);
    const clientId = cCreate.json.data.id;

    const cUpd = await req(`/api/clients/${clientId}`, {
      method: 'PATCH',
      cookie: ownerCookie,
      body: { name: 'Arun Updated' }
    });
    assert.equal(cUpd.status, 200);
    assert.equal(cUpd.json.data.name, 'Arun Updated');

    // 9. Package creation & version preservation
    const pkgRes = await req('/api/packages', {
      method: 'POST',
      cookie: ownerCookie,
      body: { name: 'Royal', category: 'Wedding', basePrice: 200000, deliverables: ['2 Candid', 'Drone'] }
    });
    assert.equal(pkgRes.status, 201);
    const pkgId = pkgRes.json.data.id;

    // 10. Quotation creation (with v1 package)
    const qtRes = await req('/api/quotations', {
      method: 'POST',
      cookie: ownerCookie,
      body: {
        clientId, packageId: pkgId, eventName: 'Arun Wedding', eventType: 'Wedding',
        eventDate: '2027-03-10', items: [{ label: 'Royal v1', qty: 1, unitPrice: 200000 }],
        discount: 10000, taxPct: 10
      }
    });
    assert.equal(qtRes.status, 201);
    const qtId = qtRes.json.data.id;

    // Upgrade package to v2 -> historical quote stays v1
    const pkgV2 = await req(`/api/packages/${pkgId}/versions`, {
      method: 'POST',
      cookie: ownerCookie,
      body: { name: 'Royal', category: 'Wedding', basePrice: 250000, deliverables: ['3 Candid', 'Drone'] }
    });
    assert.equal(pkgV2.status, 201);
    assert.equal(pkgV2.json.data.current_version, 2);

    // 11 & 12. Quotation acceptance & atomic booking conversion
    await req(`/api/quotations/${qtId}/status`, { method: 'PATCH', cookie: ownerCookie, body: { status: 'Accepted' } });
    const conv = await req(`/api/quotations/${qtId}/convert`, {
      method: 'POST',
      cookie: ownerCookie,
      body: { advance: 50000, method: 'UPI', reference: 'UTR-CONV-01' }
    });
    assert.equal(conv.status, 201);
    const eventId = conv.json.data.event.id;
    assert.equal(conv.json.data.event.package_version_number, 1);

    // 13 & 14. Freelancer assignment & overlapping availability conflict
    const frl = await req('/api/freelancers', {
      method: 'POST',
      cookie: ownerCookie,
      body: { name: 'Karthik Photo', specialty: 'Candid', phone: '9843122019', defaultRate: 8000 }
    });
    const frlId = frl.json.data.id;
    const assignOk = await req(`/api/freelancers/${frlId}/assignments`, {
      method: 'POST',
      cookie: ownerCookie,
      body: { eventId, startDate: '2027-03-10', endDate: '2027-03-11', agreedRate: 16000 }
    });
    assert.equal(assignOk.status, 201);

    const ev2 = await req('/api/events', {
      method: 'POST',
      cookie: ownerCookie,
      body: { clientId, name: 'Parallel Event', eventDate: '2027-03-11', total: 50000 }
    });
    const assignConflict = await req(`/api/freelancers/${frlId}/assignments`, {
      method: 'POST',
      cookie: ownerCookie,
      body: { eventId: ev2.json.data.event.id, startDate: '2027-03-11', endDate: '2027-03-11', agreedRate: 8000 }
    });
    assert.equal(assignConflict.status, 409);

    // 15 & 16. Invoice balance calculation & duplicate payment prevention
    const inv = await req('/api/invoices', {
      method: 'POST',
      cookie: finCookie,
      body: { eventId }
    });
    assert.equal(inv.status, 201);
    // Quote total = (200000 - 10000)*1.10 = 209000; advance paid = 50000; balance = 159000
    assert.equal(Number(inv.json.data.total_paise), 20900000);
    assert.equal(Number(inv.json.data.paid_paise), 5000000);
    assert.equal(Number(inv.json.data.balance_paise), 15900000);

    const pay1 = await req('/api/payments', {
      method: 'POST',
      cookie: finCookie,
      body: { eventId, amount: 59000, method: 'UPI', paymentDate: '2027-03-01', transactionRef: 'UTR-PAY-99' }
    });
    assert.equal(pay1.status, 201);

    const dupPay = await req('/api/payments', {
      method: 'POST',
      cookie: finCookie,
      body: { eventId, amount: 10000, method: 'Bank Transfer', paymentDate: '2027-03-02', transactionRef: 'utr-pay-99' }
    });
    assert.equal(dupPay.status, 409);

    // 17. Database transaction rollback check
    const beforeCount = (await req('/api/clients', { cookie: ownerCookie })).json.data.length;
    await assert.rejects(withTransaction(async client => {
      await client.query("INSERT INTO clients (name, phone) VALUES ('Rollback Ghost', '9999900000')");
      throw new Error('Force rollback');
    }), /Force rollback/);
    const afterCount = (await req('/api/clients', { cookie: ownerCookie })).json.data.length;
    assert.equal(afterCount, beforeCount);

    // 18. Duplicate localStorage import prevention
    const snap = {
      customers: [{ id: 'ls_c1', name: 'LS Client', phone: '9843011220', type: 'Wedding', date: '2027-04-01' }],
      events: [{ id: 'ls_e1', customerId: 'ls_c1', name: 'LS Event', total: 50000, dates: [{ date: '2027-04-01', type: 'Wedding' }] }]
    };
    const imp1 = await req('/api/migrate/local-storage', { method: 'POST', cookie: ownerCookie, body: snap });
    assert.equal(imp1.status, 200);
    assert.equal(imp1.json.data.summary.imported.clients, 1);

    const imp2 = await req('/api/migrate/local-storage', { method: 'POST', cookie: ownerCookie, body: snap });
    assert.equal(imp2.status, 409);

    // 19. Audit log creation
    const rep = await req('/api/reports/summary', { cookie: ownerCookie });
    assert.equal(rep.status, 200);
    assert.ok(rep.json.data.recentActivity.length > 0);

    // 4. Logout invalidates session
    const lo = await req('/api/auth/logout', { method: 'POST', cookie: ownerCookie });
    assert.equal(lo.status, 200);
    const afterLogout = await req('/api/auth/me', { cookie: ownerCookie });
    assert.equal(afterLogout.status, 401);
  } finally {
    server.close();
    await closePool();
  }
});
