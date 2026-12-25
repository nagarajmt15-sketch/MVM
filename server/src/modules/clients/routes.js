'use strict';

const express = require('express');
const { asyncHandler } = require('../../middleware/errorHandler');
const { requireAuth, requirePermission } = require('../../middleware/auth');
const { ok, created } = require('../../utils/response');
const { parsePagination } = require('../../utils/validate');
const crm = require('../../services/crmService');

const router = express.Router();
router.use(requireAuth);

router.get('/', requirePermission('clients.read'), asyncHandler(async (req, res) => {
  const { page, limit, offset } = parsePagination(req.query);
  const { rows, total } = await crm.listClients({
    search: req.query.search || '',
    filters: { event_type: req.query.eventType },
    limit,
    offset
  });
  return ok(res, rows, 200, { page, limit, total });
}));

router.get('/:id', requirePermission('clients.read'), asyncHandler(async (req, res) => {
  return ok(res, await crm.getClient(req.params.id));
}));

router.post('/', requirePermission('clients.write'), asyncHandler(async (req, res) => {
  return created(res, await crm.createClient(req.body || {}, req.admin.id));
}));

router.patch('/:id', requirePermission('clients.write'), asyncHandler(async (req, res) => {
  return ok(res, await crm.updateClient(req.params.id, req.body || {}, req.admin.id));
}));

router.delete('/:id', requirePermission('clients.write'), asyncHandler(async (req, res) => {
  await crm.deleteClient(req.params.id, req.admin.id);
  return ok(res, { deleted: true });
}));

module.exports = router;
