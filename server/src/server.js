'use strict';

const env = require('./config/env');
const logger = require('./utils/logger');
const { getPool, pingDb, closePool } = require('./db/pool');
const { getSetupStatus, getOrCreateSetupToken } = require('./services/authService');
const { createApp } = require('./app');

async function startServer() {
  if (env.isProd && !env.sessionSecret) {
    throw new Error('SESSION_SECRET must be explicitly set in production.');
  }

  getPool();
  const db = await pingDb();
  if (db.connected) {
    logger.info('PostgreSQL connection established');
    try {
      const setup = await getSetupStatus();
      if (!setup.initialized) {
        const token = getOrCreateSetupToken();
        logger.warn('First-run setup required: 0 administrators found. Use setup token to initialize 4 admins.', {
          setupToken: token,
          endpoint: '/api/auth/setup-admins'
        });
      }
    } catch (err) {
      logger.warn('Administrators table not ready (run npm run migrate)', { error: err.message });
    }
  } else {
    logger.warn('Starting Express without active PostgreSQL connection', { reason: db.error });
  }

  const app = createApp();
  const server = app.listen(env.port, env.host, () => {
    logger.info(`MVM Studio backend listening at http://${env.host}:${env.port}`);
  });

  let shuttingDown = false;
  async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info(`Received ${signal}, shutting down gracefully`);
    server.close(async () => {
      await closePool();
      logger.info('HTTP server and database pool closed');
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 8000).unref();
  }

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  return { app, server };
}

if (require.main === module) {
  startServer().catch(err => {
    logger.error('Failed to start server', { error: err.message });
    process.exit(1);
  });
}

module.exports = { startServer };
