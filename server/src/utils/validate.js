'use strict';

const { ValidationError } = require('./errors');

function assertRequired(value, label) {
  if (!String(value ?? '').trim()) throw new ValidationError(`${label} is required.`);
}

function assertEmail(value, label = 'Email', { required = false } = {}) {
  const s = String(value ?? '').trim();
  if (!s) {
    if (required) throw new ValidationError(`${label} is required.`);
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) {
    throw new ValidationError(`Invalid ${label.toLowerCase()}.`);
  }
}

function assertPhone(value, label = 'Phone') {
  const digits = String(value ?? '').replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) {
    throw new ValidationError(`Invalid ${label.toLowerCase()} number.`);
  }
}

function assertDate(value, label = 'Date') {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value ?? '').trim())) {
    throw new ValidationError(`${label} must be in YYYY-MM-DD format.`);
  }
}

function assertNonNegative(value, label) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw new ValidationError(`${label} must be >= 0.`);
}

function assertPositive(value, label) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) throw new ValidationError(`${label} must be > 0.`);
}

function parsePagination(query = {}) {
  const page = Math.max(1, Math.floor(Number(query.page) || 1));
  const limit = Math.min(100, Math.max(1, Math.floor(Number(query.limit) || 25)));
  const offset = (page - 1) * limit;
  return { page, limit, offset };
}

module.exports = {
  assertRequired, assertEmail, assertPhone, assertDate, assertNonNegative, assertPositive, parsePagination
};
