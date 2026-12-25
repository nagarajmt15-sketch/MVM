'use strict';

const express = require('express');
const { asyncHandler } = require('../../middleware/errorHandler');
const { requireAuth, requirePermission } = require('../../middleware/auth');
const { ok } = require('../../utils/response');
const migrationService = require('../../services/migrationService');

const router = express.Router();
router.use(requireAuth);

router.post('/local-storage', requirePermission('migrate.import'), asyncHandler(async (req, res) => {
  const summary = await migrationService.importLocalStorageState(req.body || {}, req.admin.id);
  return ok(res, { summary });
}));

module.exports = router;
