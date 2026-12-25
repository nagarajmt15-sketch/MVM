'use strict';

const express = require('express');
const { asyncHandler } = require('../../middleware/errorHandler');
const { requireAuth, requirePermission } = require('../../middleware/auth');
const { ok, created } = require('../../utils/response');
const { parsePagination } = require('../../utils/validate');
const partners = require('../../services/partnerService');

const router = express.Router();
router.use(requireAuth);

router.get('/', requirePermission('vendors.read'), asyncHandler(async (req, res) => {
  const { page, limit, offset } = parsePagination(req.query);
  const { rows, total } = await partners.listVendors({ search: req.query.search || '', limit, offset });
  return ok(res, rows, 200, { page, limit, total });
}));

router.post('/', requirePermission('vendors.write'), asyncHandler(async (req, res) => {
  return created(res, await partners.createVendor(req.body || {}, req.admin.id));
}));

router.post('/:id/orders', requirePermission('vendors.write'), asyncHandler(async (req, res) => {
  return created(res, await partners.createVendorOrder(req.params.id, req.body || {}, req.admin.id));
}));

module.exports = router;
