'use strict';

const express = require('express');
const { asyncHandler } = require('../../middleware/errorHandler');
const { requireAuth, requirePermission } = require('../../middleware/auth');
const { ok, created } = require('../../utils/response');
const { parsePagination } = require('../../utils/validate');
const ops = require('../../services/operationsService');

const router = express.Router();
router.use(requireAuth);

router.get('/', requirePermission('photos.read'), asyncHandler(async (req, res) => {
  const { page, limit, offset } = parsePagination(req.query);
  const { rows, total } = await ops.listPhotoAssets({
    search: req.query.search || '',
    filters: { event_id: req.query.eventId, format: req.query.format },
    limit,
    offset
  });
  return ok(res, rows, 200, { page, limit, total });
}));

router.post('/assets', requirePermission('photos.write'), asyncHandler(async (req, res) => {
  return created(res, await ops.registerPhotoAsset(req.body || {}, req.admin.id));
}));

router.post('/assets/:id/versions', requirePermission('photos.write'), asyncHandler(async (req, res) => {
  return created(res, await ops.addPhotoVersion(req.params.id, req.body || {}, req.admin.id));
}));

router.post('/events/:eventId/selections', requirePermission('photos.write'), asyncHandler(async (req, res) => {
  return created(res, await ops.createPhotoSelection(req.params.eventId, req.body || {}, req.admin.id));
}));

router.post('/events/:eventId/workflow', requirePermission('photos.write'), asyncHandler(async (req, res) => {
  return ok(res, await ops.setEditingQcAndDeliver(req.params.eventId, req.body || {}, req.admin.id));
}));

module.exports = router;
