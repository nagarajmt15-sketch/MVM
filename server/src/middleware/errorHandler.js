'use strict';

const logger = require('../utils/logger');
const { AppError } = require('../utils/errors');
const { fail } = require('../utils/response');

const asyncHandler = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function errorHandler(err, req, res, _next) {
  if (err instanceof AppError) {
    return fail(res, err.statusCode, err.code, err.message, err.details);
  }

  // PostgreSQL error codes
  if (err && err.code === '23505') {
    return fail(res, 409, 'DUPLICATE_RECORD', 'A record with the same unique key already exists.', {
      constraint: err.constraint || undefined
    });
  }
  if (err && err.code === '23P01') {
    return fail(res, 409, 'SCHEDULE_CONFLICT', 'Overlapping assignment conflicts with an existing confirmed schedule.');
  }
  if (err && err.code === '23503') {
    return fail(res, 409, 'RELATION_CONFLICT', 'Referenced record does not exist or has dependent records.');
  }
  if (err && err.code === '22P02') {
    return fail(res, 400, 'INVALID_ID', 'Invalid identifier or value syntax.');
  }
  if (err && (err.code === 'DB_NOT_CONFIGURED' || err.code === 'ECONNREFUSED')) {
    return fail(res, 503, 'DATABASE_UNAVAILABLE', 'PostgreSQL database is unavailable.');
  }

  logger.error('Unhandled API error', {
    method: req.method,
    path: req.originalUrl,
    error: err ? err.message : 'Unknown error'
  });

  return fail(res, 500, 'INTERNAL_ERROR', 'Internal server error');
}

module.exports = { asyncHandler, errorHandler };
