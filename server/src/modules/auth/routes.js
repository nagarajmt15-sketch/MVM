'use strict';

const express = require('express');
const env = require('../../config/env');
const { asyncHandler } = require('../../middleware/errorHandler');
const { requireAuth } = require('../../middleware/auth');
const { ok, created } = require('../../utils/response');
const authService = require('../../services/authService');

const router = express.Router();

function setSessionCookie(res, rawToken, expiresAt) {
  res.cookie(env.sessionCookieName, rawToken, {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: env.cookieSameSite,
    expires: expiresAt,
    path: '/'
  });
}

router.get('/setup-status', asyncHandler(async (_req, res) => {
  const status = await authService.getSetupStatus();
  return ok(res, status);
}));

router.post('/setup-admins', asyncHandler(async (req, res) => {
  const admins = await authService.setupInitialAdmins(req.body || {});
  return created(res, { admins });
}));

router.post('/login', asyncHandler(async (req, res) => {
  const { email, password } = req.body || {};
  const result = await authService.login({
    email,
    password,
    ipAddress: req.ip || '',
    userAgent: req.get('user-agent') || ''
  });
  setSessionCookie(res, result.rawToken, result.expiresAt);
  return ok(res, { admin: result.admin, expiresAt: result.expiresAt });
}));

router.post('/logout', requireAuth, asyncHandler(async (req, res) => {
  await authService.logout(req.admin.sessionId, req.admin.id);
  res.clearCookie(env.sessionCookieName, { path: '/' });
  return ok(res, { loggedOut: true });
}));

router.get('/me', requireAuth, asyncHandler(async (req, res) => {
  return ok(res, { admin: req.admin });
}));

router.post('/change-password', requireAuth, asyncHandler(async (req, res) => {
  await authService.changePassword(req.admin.id, req.body || {});
  res.clearCookie(env.sessionCookieName, { path: '/' });
  return ok(res, { passwordChanged: true });
}));

module.exports = router;
