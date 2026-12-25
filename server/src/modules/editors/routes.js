'use strict';

const express = require('express');
const { asyncHandler } = require('../../middleware/errorHandler');
const { requireAuth, requirePermission } = require('../../middleware/auth');
const { ok, created } = require('../../utils/response');
const { parsePagination } = require('../../utils/validate');
const partners = require('../../services/partnerService');

const router = express.Router();
router.use(requireAuth);

router.get('/', requirePermission('editors.read'), asyncHandler(async (req, res) => {
  const { page, limit, offset } = parsePagination(req.query);
  const { rows, total } = await partners.listEditors({ search: req.query.search || '', limit, offset });
  return ok(res, rows, 200, { page, limit, total });
}));

router.post('/', requirePermission('editors.write'), asyncHandler(async (req, res) => {
  return created(res, await partners.createEditor(req.body || {}, req.admin.id));
}));

router.post('/:id/assignments', requirePermission('editors.write'), asyncHandler(async (req, res) => {
  return created(res, await partners.assignEditor(req.params.id, req.body || {}, req.admin.id));
}));

module.exports = router;
