'use strict';

const { Pool } = require('pg');
const env = require('../config/env');
const logger = require('../utils/logger');

let pool = null;

function createPool(connectionString = env.databaseUrl) {
  if (!connectionString) return null;
  return new Pool({
    connectionString,
    max: env.pgPoolMax,
    ssl: env.pgSsl ? { rejectUnauthorized: false } : false,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000
  });
}

function getPool() {
  if (!pool && env.databaseUrl) {
    pool = createPool(env.databaseUrl);
    pool.on('error', err => {
      logger.error('Unexpected PostgreSQL pool error', { error: err.message });
    });
  }
  return pool;
}

function setPool(customPool) {
  pool = customPool;
}

async function query(text, params = []) {
  const p = getPool();
  if (!p) {
    const err = new Error('DATABASE_URL is not configured');
    err.code = 'DB_NOT_CONFIGURED';
    throw err;
  }
  return p.query(text, params);
}

/**
 * Executes fn(client) inside an ACID PostgreSQL transaction.
 * Automatically commits on success and rolls back on any error.
 */
async function withTransaction(fn) {
  const p = getPool();
  if (!p) {
    const err = new Error('DATABASE_URL is not configured');
    err.code = 'DB_NOT_CONFIGURED';
    throw err;
  }
  const client = await p.connect();
  try {
    await client.query('BEGIN');
    const res = await fn(client);
    await client.query('COMMIT');
    return res;
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ignore rollback error */ }
    throw err;
  } finally {
    client.release();
  }
}

async function pingDb() {
  const p = getPool();
  if (!p) return { connected: false, error: 'DATABASE_URL is not configured' };
  try {
    const res = await p.query('SELECT NOW() AS server_time');
    return { connected: true, serverTime: res.rows[0].server_time };
  } catch (err) {
    return { connected: false, error: err.message };
  }
}

async function closePool() {
  if (pool) {
    const p = pool;
    pool = null;
    await p.end();
  }
}

module.exports = { createPool, getPool, setPool, query, withTransaction, pingDb, closePool };
