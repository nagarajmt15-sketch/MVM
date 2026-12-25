'use strict';

const fs = require('fs');
const path = require('path');
const { createPool, withTransaction, setPool, closePool } = require('./pool');
const env = require('../config/env');

const MIGRATIONS_DIR = path.resolve(__dirname, '../../migrations');

async function ensureMigrationsTable(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
}

async function runMigrations({ statusOnly = false } = {}) {
  const files = fs.readdirSync(MIGRATIONS_DIR)
    .filter(f => f.endsWith('.sql'))
    .sort();

  const applied = [];
  const pending = [];

  await withTransaction(async client => {
    await ensureMigrationsTable(client);
    const res = await client.query('SELECT filename FROM schema_migrations ORDER BY filename');
    const done = new Set(res.rows.map(r => r.filename));

    for (const f of files) {
      if (done.has(f)) {
        applied.push(f);
      } else if (statusOnly) {
        pending.push(f);
      } else {
        const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8');
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [f]);
        applied.push(f);
      }
    }
  });

  return { applied, pending };
}

if (require.main === module) {
  (async () => {
    if (!env.databaseUrl) {
      console.error('ERROR: DATABASE_URL is not set. Configure .env before running migrations.');
      process.exit(1);
    }
    const p = createPool(env.databaseUrl);
    setPool(p);
    try {
      const statusOnly = process.argv.includes('--status');
      const res = await runMigrations({ statusOnly });
      console.log(JSON.stringify(res, null, 2));
    } catch (err) {
      console.error('Migration failed:', err.message);
      process.exit(1);
    } finally {
      await closePool();
    }
  })();
}

module.exports = { runMigrations };
