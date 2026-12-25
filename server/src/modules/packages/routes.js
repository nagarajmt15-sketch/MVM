'use strict';

const express = require('express');
const { asyncHandler } = require('../../middleware/errorHandler');
const { requireAuth, requirePermission } = require('../../middleware/auth');
const { ok, created } = require('../../utils/response');
const { parsePagination } = require('../../utils/validate');
const crm = require('../../services/crmService');

const router = express.Router();
router.use(requireAuth);

router.get('/', requirePermission('packages.read'), asyncHandler(async (req, res) => {
  const { page, limit, offset } = parsePagination(req.query);
  const { rows, total } = await crm.listPackages({
    search: req.query.search || '',
    filters: { category: req.query.category },
    limit,
    offset
  });
  return ok(res, rows, 200, { page, limit, total });
}));

router.post('/', requirePermission('packages.write'), asyncHandler(async (req, res) => {
  return created(res, await crm.createPackage(req.body || {}, req.admin.id));
}));

router.post('/:id/versions', requirePermission('packages.write'), asyncHandler(async (req, res) => {
  return created(res, await crm.createPackageVersion(req.params.id, req.body || {}, req.admin.id));
}));

module.exports = router;
