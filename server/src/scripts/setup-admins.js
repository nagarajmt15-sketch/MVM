'use strict';

/**
 * Interactive CLI helper to initialize the 4 administrator accounts safely
 * without any universal default password in code or Git.
 * Usage: node server/src/scripts/setup-admins.js <admins-json-file>
 */
const fs = require('fs');
const path = require('path');
const env = require('../config/env');
const { createPool, setPool, closePool } = require('../db/pool');
const { setupInitialAdmins, getOrCreateSetupToken } = require('../services/authService');

async function main() {
  const fileArg = process.argv[2];
  if (!fileArg) {
    console.error('Usage: node server/src/scripts/setup-admins.js <path-to-4-admins.json>');
    console.error('Each admin object requires: { email, fullName, password (>=10 chars), roleSlug, jobTitle }');
    process.exit(1);
  }
  if (!env.databaseUrl) {
    console.error('ERROR: DATABASE_URL is not configured in .env');
    process.exit(1);
  }
  const admins = JSON.parse(fs.readFileSync(path.resolve(fileArg), 'utf8'));
  const pool = createPool(env.databaseUrl);
  setPool(pool);
  try {
    const setupToken = getOrCreateSetupToken();
    const created = await setupInitialAdmins({ setupToken, admins });
    console.log('Created 4 administrator accounts:', created.map(a => ({ id: a.id, email: a.email, roleSlug: a.roleSlug })));
  } finally {
    await closePool();
  }
}

main().catch(err => {
  console.error('Setup failed:', err.message);
  process.exit(1);
});
