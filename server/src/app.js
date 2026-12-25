'use strict';

const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const env = require('./config/env');
const { pingDb } = require('./db/pool');
const { ok, fail } = require('./utils/response');
const { errorHandler } = require('./middleware/errorHandler');

const authRoutes = require('./modules/auth/routes');
const userRoutes = require('./modules/users/routes');
const clientRoutes = require('./modules/clients/routes');
const enquiryRoutes = require('./modules/enquiries/routes');
const packageRoutes = require('./modules/packages/routes');
const quotationRoutes = require('./modules/quotations/routes');
const bookingRoutes = require('./modules/bookings/routes');
const eventRoutes = require('./modules/events/routes');
const freelancerRoutes = require('./modules/freelancers/routes');
const editorRoutes = require('./modules/editors/routes');
const vendorRoutes = require('./modules/vendors/routes');
const invoiceRoutes = require('./modules/invoices/routes');
const paymentRoutes = require('./modules/payments/routes');
const expenseRoutes = require('./modules/expenses/routes');
const photoRoutes = require('./modules/photos/routes');
const couponRoutes = require('./modules/coupons/routes');
const communicationRoutes = require('./modules/communication/routes');
const archiveRoutes = require('./modules/archive/routes');
const reportRoutes = require('./modules/reports/routes');
const migrateRoutes = require('./modules/migrate/routes');

function createApp() {
  const app = express();

  app.disable('x-powered-by');
  // Preserve inline handlers and CDN fonts/jsPDF used by existing index.html/script.js
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(express.json({ limit: '5mb' }));
  app.use(cookieParser());

  app.get('/api/health', async (_req, res) => {
    const db = await pingDb();
    const payload = {
      status: db.connected ? 'ok' : 'degraded',
      database: db.connected ? 'connected' : 'unavailable',
      ...(db.error ? { databaseError: db.error } : {}),
      currency: env.currency,
      taxRuleVersion: env.taxRuleVersion,
      uptimeSeconds: Math.round(process.uptime())
    };
    return db.connected ? ok(res, payload) : res.status(503).json({ ok: false, data: payload });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/clients', clientRoutes);
  app.use('/api/enquiries', enquiryRoutes);
  app.use('/api/packages', packageRoutes);
  app.use('/api/quotations', quotationRoutes);
  app.use('/api/bookings', bookingRoutes);
  app.use('/api/events', eventRoutes);
  app.use('/api/freelancers', freelancerRoutes);
  app.use('/api/editors', editorRoutes);
  app.use('/api/vendors', vendorRoutes);
  app.use('/api/invoices', invoiceRoutes);
  app.use('/api/payments', paymentRoutes);
  app.use('/api/expenses', expenseRoutes);
  app.use('/api/photos', photoRoutes);
  app.use('/api/coupons', couponRoutes);
  app.use('/api/communication', communicationRoutes);
  app.use('/api/archive', archiveRoutes);
  app.use('/api/reports', reportRoutes);
  app.use('/api/migrate', migrateRoutes);

  app.use('/api/*', (_req, res) => fail(res, 404, 'NOT_FOUND', 'API endpoint not found'));

  // Serve ONLY the existing frontend static assets (never expose server/, .env, or package files)
  const rootDir = path.resolve(__dirname, '../..');
  const publicFiles = new Set(['/', '/index.html', '/style.css', '/core.js', '/script.js']);
  app.get(['/', '/index.html', '/style.css', '/core.js', '/script.js'], (req, res, next) => {
    const reqPath = req.path === '/' ? '/index.html' : req.path;
    if (!publicFiles.has(reqPath)) return next();
    return res.sendFile(path.join(rootDir, reqPath.slice(1)));
  });

  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
