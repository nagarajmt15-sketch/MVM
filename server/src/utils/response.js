'use strict';

function ok(res, data, status = 200, meta = undefined) {
  const payload = { ok: true, data };
  if (meta !== undefined) payload.meta = meta;
  return res.status(status).json(payload);
}

function created(res, data, meta = undefined) {
  return ok(res, data, 201, meta);
}

function fail(res, status, code, message, details = undefined) {
  const err = { code, message };
  if (details !== undefined && details !== null) err.details = details;
  return res.status(status).json({ ok: false, error: err });
}

module.exports = { ok, created, fail };
