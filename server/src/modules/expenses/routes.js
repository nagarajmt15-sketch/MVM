'use strict';

const express = require('express');
const { asyncHandler } = require('../../middleware/errorHandler');
const { requireAuth, requirePermission } = require('../../middleware/auth');
const { ok, created } = require('../../utils/response');
const { parsePagination } = require('../../utils/validate');
const finance = require('../../services/financeService');

const router = express.Router();
router.use(requireAuth);

router.get('/', requirePermission('expenses.read'), asyncHandler(async (req, res) => {
  const { page, limit, offset } = parsePagination(req.query);
  const { rows, total } = await finance.listExpenses({
    search: req.query.search || '',
    filters: { category: req.query.category, event_id: req.query.eventId },
    limit,
    offset
  });
  return ok(res, rows, 200, { page, limit, total });
}));

router.post('/', requirePermission('expenses.write'), asyncHandler(async (req, res) => {
  return created(res, await finance.createExpense(req.body || {}, req.admin.id));
}));

router.delete('/:id', requirePermission('expenses.write'), asyncHandler(async (req, res) => {
  await finance.deleteExpense(req.params.id, req.admin.id);
  return ok(res, { deleted: true });
}));

module.exports = router;
