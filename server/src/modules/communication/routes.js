'use strict';

const express = require('express');
const { asyncHandler } = require('../../middleware/errorHandler');
const { requireAuth, requirePermission } = require('../../middleware/auth');
const { ok } = require('../../utils/response');
const ops = require('../../services/operationsService');

const router = express.Router();
router.use(requireAuth);

router.get('/logs', requirePermission('communication.read'), asyncHandler(async (req, res) => {
  return ok(res, await ops.getCommunicationLogs(Number(req.query.limit) || 50));
}));

router.put('/preferences/:clientId', requirePermission('communication.write'), asyncHandler(async (req, res) => {
  return ok(res, await ops.upsertCommunicationPreference(req.params.clientId, req.body || {}, req.admin.id));
}));

module.exports = router;
