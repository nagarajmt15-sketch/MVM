'use strict';

const path = require('path');
const crypto = require('crypto');
require('dotenv').config({ path: path.resolve(process.cwd(), '.env') });

const nodeEnv = process.env.NODE_ENV || 'development';
const isProd = nodeEnv === 'production';

// Ephemeral dev-only fallback if SESSION_SECRET is unset outside production
const sessionSecret = process.env.SESSION_SECRET && process.env.SESSION_SECRET !== 'CHANGE_ME_DEV_SESSION_SECRET_32_CHARS_MIN'
  ? process.env.SESSION_SECRET
  : (isProd ? '' : crypto.randomBytes(32).toString('hex'));

module.exports = {
  nodeEnv,
  isProd,
  port: Number(process.env.PORT || 3000),
  host: process.env.HOST || '127.0.0.1',
  appOrigin: process.env.APP_ORIGIN || 'http://127.0.0.1:3000',
  databaseUrl: process.env.DATABASE_URL || '',
  testDatabaseUrl: process.env.TEST_DATABASE_URL || '',
  pgSsl: process.env.PG_SSL === 'true',
  pgPoolMax: Number(process.env.PG_POOL_MAX || 10),
  sessionSecret,
  sessionCookieName: process.env.SESSION_COOKIE_NAME || 'mvm_sid',
  sessionTtlHours: Math.max(1, Number(process.env.SESSION_TTL_HOURS || 24)),
  cookieSecure: process.env.COOKIE_SECURE === 'true' || isProd,
  cookieSameSite: process.env.COOKIE_SAME_SITE || 'lax',
  currency: process.env.DEFAULT_CURRENCY || 'INR',
  defaultTaxPct: Number(process.env.DEFAULT_TAX_PCT || 0),
  taxRuleVersion: process.env.TAX_RULE_VERSION || '2026-v1',
  setupBootstrapToken: process.env.SETUP_BOOTSTRAP_TOKEN || '',
  adapters: {
    storageProvider: process.env.STORAGE_PROVIDER || 'local',
    storageLocalDir: process.env.STORAGE_LOCAL_DIR || './uploads',
    emailProvider: process.env.EMAIL_PROVIDER || 'none',
    emailFrom: process.env.EMAIL_FROM || 'noreply@example.invalid',
    messagingProvider: process.env.MESSAGING_PROVIDER || 'none',
    paymentGateway: process.env.PAYMENT_GATEWAY || 'none',
    backupProvider: process.env.BACKUP_PROVIDER || 'none'
  }
};
