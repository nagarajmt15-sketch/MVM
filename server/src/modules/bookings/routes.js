'use strict';

const express = require('express');
const { asyncHandler } = require('../../middleware/errorHandler');
const { requireAuth, requirePermission } = require('../../middleware/auth');
const { ok } = require('../../utils/response');
const { parsePagination } = require('../../utils/validate');
const crm = require('../../services/crmService');

const router = express.Router();
router.use(requireAuth);

router.get('/', requirePermission('bookings.read'), asyncHandler(async (req, res) => {
  const { page, limit, offset } = parsePagination(req.query);
  const { rows, total } = await crm.listBookings({
    search: req.query.search || '',
    filters: { status: req.query.status, client_id: req.query.clientId },
    limit,
    offset
  });
  return ok(res, rows, 200, { page, limit, total });
}));

module.exports = router;
