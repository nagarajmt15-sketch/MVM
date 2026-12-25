'use strict';

const express = require('express');
const { asyncHandler } = require('../../middleware/errorHandler');
const { requireAuth, requirePermission } = require('../../middleware/auth');
const { ok } = require('../../utils/response');
const authService = require('../../services/authService');

const router = express.Router();
router.use(requireAuth);

router.get('/', requirePermission('users.manage'), asyncHandler(async (_req, res) => {
  const users = await authService.listUsers();
  return ok(res, { users });
}));

router.patch('/:id/status', requirePermission('users.manage'), asyncHandler(async (req, res) => {
  const user = await authService.updateUserStatus(req.params.id, req.body && req.body.isActive, req.admin.id);
  return ok(res, { user });
}));

router.patch('/:id/role', requirePermission('users.manage'), asyncHandler(async (req, res) => {
  const user = await authService.updateUserRole(req.params.id, req.body || {}, req.admin.id);
  return ok(res, { user });
}));

module.exports = router;
