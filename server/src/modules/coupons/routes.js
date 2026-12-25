'use strict';

const express = require('express');
const { asyncHandler } = require('../../middleware/errorHandler');
const { requireAuth, requirePermission } = require('../../middleware/auth');
const { ok, created } = require('../../utils/response');
const { parsePagination } = require('../../utils/validate');
const { toPaise } = require('../../utils/money');
const finance = require('../../services/financeService');

const router = express.Router();
router.use(requireAuth);

router.get('/', requirePermission('coupons.read'), asyncHandler(async (req, res) => {
  const { page, limit, offset } = parsePagination(req.query);
  const { rows, total } = await finance.listCoupons({ search: req.query.search || '', limit, offset });
  return ok(res, rows, 200, { page, limit, total });
}));

router.post('/', requirePermission('coupons.write'), asyncHandler(async (req, res) => {
  return created(res, await finance.createCoupon(req.body || {}, req.admin.id));
}));

router.post('/validate', requirePermission('coupons.read'), asyncHandler(async (req, res) => {
  const { code, subtotal = 0 } = req.body || {};
  const result = await finance.validateCouponForSubtotal(code, toPaise(subtotal));
  return ok(res, result);
}));

module.exports = router;
