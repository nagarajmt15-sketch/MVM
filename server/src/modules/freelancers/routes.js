'use strict';

const express = require('express');
const { asyncHandler } = require('../../middleware/errorHandler');
const { requireAuth, requirePermission } = require('../../middleware/auth');
const { ok, created } = require('../../utils/response');
const { parsePagination } = require('../../utils/validate');
const partners = require('../../services/partnerService');

const router = express.Router();
router.use(requireAuth);

router.get('/', requirePermission('freelancers.read'), asyncHandler(async (req, res) => {
  const { page, limit, offset } = parsePagination(req.query);
  const { rows, total } = await partners.listFreelancers({
    search: req.query.search || '',
    filters: { status: req.query.status },
    limit,
    offset
  });
  return ok(res, rows, 200, { page, limit, total });
}));

router.post('/', requirePermission('freelancers.write'), asyncHandler(async (req, res) => {
  return created(res, await partners.createFreelancer(req.body || {}, req.admin.id));
}));

router.post('/:id/availability', requirePermission('freelancers.write'), asyncHandler(async (req, res) => {
  return created(res, await partners.addFreelancerBlackout(req.params.id, req.body || {}, req.admin.id));
}));

router.post('/:id/assignments', requirePermission('freelancers.write'), asyncHandler(async (req, res) => {
  return created(res, await partners.assignFreelancer(req.params.id, req.body || {}, req.admin.id));
}));

router.post('/assignments/:assignmentId/complete', requirePermission('freelancers.write'), asyncHandler(async (req, res) => {
  return ok(res, await partners.completeFreelancerAssignment(req.params.assignmentId, req.admin.id));
}));

module.exports = router;
