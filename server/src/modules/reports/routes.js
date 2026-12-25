'use strict';

const express = require('express');
const { asyncHandler } = require('../../middleware/errorHandler');
const { requireAuth, requirePermission } = require('../../middleware/auth');
const { ok } = require('../../utils/response');
const ops = require('../../services/operationsService');

const router = express.Router();
router.use(requireAuth);

router.get('/summary', requirePermission('reports.read'), asyncHandler(async (_req, res) => {
  return ok(res, await ops.getReportsSummary());
}));

module.exports = router;
