'use strict';

const express = require('express');
const { asyncHandler } = require('../../middleware/errorHandler');
const { requireAuth, requirePermission } = require('../../middleware/auth');
const { ok, created } = require('../../utils/response');
const { parsePagination } = require('../../utils/validate');
const finance = require('../../services/financeService');

const router = express.Router();
router.use(requireAuth);

router.get('/', requirePermission('payments.read'), asyncHandler(async (req, res) => {
  const { page, limit, offset } = parsePagination(req.query);
  const { rows, total } = await finance.listPayments({
    search: req.query.search || '',
    filters: { event_id: req.query.eventId, method: req.query.method },
    limit,
    offset
  });
  return ok(res, rows, 200, { page, limit, total });
}));

router.post('/', requirePermission('payments.write'), asyncHandler(async (req, res) => {
  return created(res, await finance.recordPayment(req.body || {}, req.admin.id));
}));

module.exports = router;
