'use strict';

const express = require('express');
const { asyncHandler } = require('../../middleware/errorHandler');
const { requireAuth, requirePermission } = require('../../middleware/auth');
const { ok, created } = require('../../utils/response');
const { parsePagination } = require('../../utils/validate');
const crm = require('../../services/crmService');

const router = express.Router();
router.use(requireAuth);

router.get('/', requirePermission('quotations.read'), asyncHandler(async (req, res) => {
  const { page, limit, offset } = parsePagination(req.query);
  const { rows, total } = await crm.listQuotations({
    search: req.query.search || '',
    filters: { status: req.query.status, client_id: req.query.clientId },
    limit,
    offset
  });
  return ok(res, rows, 200, { page, limit, total });
}));

router.post('/', requirePermission('quotations.write'), asyncHandler(async (req, res) => {
  return created(res, await crm.createQuotation(req.body || {}, req.admin.id));
}));

router.post('/:id/revise', requirePermission('quotations.write'), asyncHandler(async (req, res) => {
  return ok(res, await crm.reviseQuotation(req.params.id, req.body || {}, req.admin.id));
}));

router.patch('/:id/status', requirePermission('quotations.write'), asyncHandler(async (req, res) => {
  return ok(res, await crm.setQuotationStatus(req.params.id, req.body && req.body.status, req.admin.id));
}));

router.post('/:id/convert', requirePermission('bookings.write'), asyncHandler(async (req, res) => {
  return created(res, await crm.convertQuotationToBooking(req.params.id, req.body || {}, req.admin.id));
}));

module.exports = router;
