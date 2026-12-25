'use strict';

const express = require('express');
const { asyncHandler } = require('../../middleware/errorHandler');
const { requireAuth, requirePermission } = require('../../middleware/auth');
const { ok, created } = require('../../utils/response');
const { parsePagination } = require('../../utils/validate');
const finance = require('../../services/financeService');

const router = express.Router();
router.use(requireAuth);

router.get('/', requirePermission('invoices.read'), asyncHandler(async (req, res) => {
  const { page, limit, offset } = parsePagination(req.query);
  const { rows, total } = await finance.listInvoices({
    search: req.query.search || '',
    filters: { status: req.query.status, event_id: req.query.eventId },
    limit,
    offset
  });
  return ok(res, rows, 200, { page, limit, total });
}));

router.post('/', requirePermission('invoices.write'), asyncHandler(async (req, res) => {
  return created(res, await finance.createInvoice(req.body || {}, req.admin.id));
}));

module.exports = router;
