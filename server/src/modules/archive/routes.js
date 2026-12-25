'use strict';

const express = require('express');
const { asyncHandler } = require('../../middleware/errorHandler');
const { requireAuth, requirePermission } = require('../../middleware/auth');
const { ok, created } = require('../../utils/response');
const ops = require('../../services/operationsService');

const router = express.Router();
router.use(requireAuth);

router.get('/events/:eventId/eligibility', requirePermission('archive.read'), asyncHandler(async (req, res) => {
  return ok(res, await ops.checkArchiveEligibility(req.params.eventId));
}));

router.post('/events/:eventId', requirePermission('archive.write'), asyncHandler(async (req, res) => {
  return created(res, await ops.createArchiveJob(req.params.eventId, req.body && req.body.retentionUntil, req.admin.id));
}));

module.exports = router;
