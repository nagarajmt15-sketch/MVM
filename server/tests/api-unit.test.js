'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createApp } = require('../src/app');
const { hashPassword, verifyPassword, hashToken, generateToken } = require('../src/utils/crypto');
const { toPaise, fromPaise, calcTotalsPaise } = require('../src/utils/money');
const { setSessionLoaderForTest } = require('../src/middleware/auth');
const { validateLocalStoragePayload } = require('../src/services/migrationService');
const { PostgresDataRepository } = require('../src/repositories/PostgresDataRepository');

function startTestServer() {
  const app = createApp();
  return new Promise(resolve => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

test('Password hashing (scrypt) and token hashing', () => {
  const h1 = hashPassword('MvmStudio@2026!');
  const h2 = hashPassword('MvmStudio@2026!');
  assert.notEqual(h1, h2); // unique per-user random salt
  assert.equal(verifyPassword('MvmStudio@2026!', h1), true);
  assert.equal(verifyPassword('wrong-pass', h1), false);

  const raw = generateToken(24);
  assert.equal(raw.length, 48);
  assert.notEqual(hashToken(raw), raw);
  assert.equal(hashToken(raw), hashToken(raw));
});

test('Integer minor currency unit calculations (paise)', () => {
  assert.equal(toPaise(285000), 28500000);
  assert.equal(fromPaise(28500000), 285000);
  const calc = calcTotalsPaise(
    [{ label: 'Wedding', qty: 1, unitPrice: 100000 }, { label: 'Add-on', qty: 2, unitPrice: 12500 }],
    toPaise(5000),
    18,
    '2026-v1'
  );
  // Subtotal 125000 - 5000 = 120000; 18% GST = 21600; Total = 141600
  assert.equal(calc.subtotalPaise, 12500000);
  assert.equal(calc.discountPaise, 500000);
  assert.equal(calc.taxPaise, 2160000);
  assert.equal(calc.totalPaise, 14160000);
  assert.equal(calc.taxRuleVersion, '2026-v1');
});

test('localStorage payload structure validation', () => {
  assert.throws(() => validateLocalStoragePayload(null), /must be a JSON object/);
  assert.throws(() => validateLocalStoragePayload({ customers: [] }), /events arrays are required/);
  assert.doesNotThrow(() => validateLocalStoragePayload({ customers: [], events: [] }));
});

test('PostgresDataRepository rejects unwhitelisted tables and uses parameterized SQL', async () => {
  const repo = new PostgresDataRepository();
  await assert.rejects(() => repo.findMany('users; DROP TABLE clients;--'), /Unsupported repository table/);
  const captured = [];
  await repo.exec('SELECT $1::text', ['safe'], {
    query: async (sql, params) => { captured.push({ sql, params }); return { rows: [] }; }
  });
  assert.equal(captured[0].sql, 'SELECT $1::text');
  assert.deepEqual(captured[0].params, ['safe']);
});

test('HTTP Express endpoints: health, 401 unauthorized, 403 RBAC, static isolation', async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    // 1. Health honestly reports DB unavailable when DATABASE_URL is not connected
    const hRes = await fetch(`${baseUrl}/api/health`);
    const hJson = await hRes.json();
    assert.equal(hRes.status, 503);
    assert.equal(hJson.data.database, 'unavailable');

    // 2. Unauthorized access across protected routes returns 401
    for (const p of ['/api/clients', '/api/quotations', '/api/payments', '/api/users', '/api/migrate/local-storage', '/api/auth/me']) {
      const r = await fetch(`${baseUrl}${p}`);
      assert.equal(r.status, 401, `Expected 401 for ${p}`);
    }

    // 3. Permission denial returns 403 when authenticated without required permission
    setSessionLoaderForTest(async token => token === 'valid-finance-tok' ? ({
      id: 'adm-fin', sessionId: 'sess-1', email: 'fin@mvm.test', fullName: 'Finance Lead',
      roleSlug: 'finance_lead', roleName: 'Finance Lead', permissions: ['invoices.read', 'payments.read']
    }) : null);

    const denyUsers = await fetch(`${baseUrl}/api/users`, { headers: { cookie: 'mvm_sid=valid-finance-tok' } });
    assert.equal(denyUsers.status, 403);

    const denyClientsWrite = await fetch(`${baseUrl}/api/clients`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: 'mvm_sid=valid-finance-tok' },
      body: JSON.stringify({ name: 'Test', phone: '9843012345' })
    });
    assert.equal(denyClientsWrite.status, 403);

    // 4. Allowed endpoint passes auth+RBAC and hits DB layer (503 when DB unconfigured)
    const allowMe = await fetch(`${baseUrl}/api/auth/me`, { headers: { cookie: 'mvm_sid=valid-finance-tok' } });
    assert.equal(allowMe.status, 200);
    const meJson = await allowMe.json();
    assert.equal(meJson.data.admin.email, 'fin@mvm.test');
    assert.equal(meJson.data.admin.password_hash, undefined);

    // 5. Existing static frontend is served; sensitive server/env files are NOT exposed
    const idxRes = await fetch(`${baseUrl}/index.html`);
    assert.equal(idxRes.status, 200);
    const envRes = await fetch(`${baseUrl}/.env.example`);
    assert.equal(envRes.status, 404);
    const srvRes = await fetch(`${baseUrl}/server/src/config/env.js`);
    assert.equal(srvRes.status, 404);
  } finally {
    setSessionLoaderForTest(null);
    server.close();
  }
});
