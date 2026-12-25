'use strict';

const env = require('../config/env');
const { query } = require('../db/pool');
const { hashToken } = require('../utils/crypto');
const { AuthError, ForbiddenError } = require('../utils/errors');

async function loadSessionAdmin(rawToken) {
  if (!rawToken) return null;
  const tokenHash = hashToken(rawToken);
  const res = await query(
    `SELECT
       s.id AS session_id,
       s.expires_at,
       a.id AS admin_id,
       a.email,
       a.full_name,
       a.job_title,
       a.responsibilities,
       a.is_active,
       r.id AS role_id,
       r.slug AS role_slug,
       r.name AS role_name,
       COALESCE(
         (SELECT array_agg(p.code)
          FROM role_permissions rp
          JOIN permissions p ON p.id = rp.permission_id
          WHERE rp.role_id = r.id),
         ARRAY[]::text[]
       ) AS permissions
     FROM user_sessions s
     JOIN administrators a ON a.id = s.admin_id
     JOIN roles r ON r.id = a.role_id
     WHERE s.token_hash = $1
       AND s.revoked_at IS NULL
       AND s.expires_at > NOW()`,
    [tokenHash]
  );
  if (!res.rows.length) return null;
  const row = res.rows[0];
  if (!row.is_active) return null;
  return {
    sessionId: row.session_id,
    expiresAt: row.expires_at,
    id: row.admin_id,
    email: row.email,
    fullName: row.full_name,
    jobTitle: row.job_title,
    responsibilities: row.responsibilities,
    roleId: row.role_id,
    roleSlug: row.role_slug,
    roleName: row.role_name,
    permissions: row.permissions || []
  };
}

let sessionLoader = loadSessionAdmin;

function setSessionLoaderForTest(fn) {
  sessionLoader = fn || loadSessionAdmin;
}

async function requireAuth(req, _res, next) {
  try {
    const rawToken = req.cookies && req.cookies[env.sessionCookieName];
    if (!rawToken) return next(new AuthError('Session cookie missing. Please sign in.'));
    const admin = await sessionLoader(rawToken);
    if (!admin) return next(new AuthError('Session expired, revoked, or account inactive.'));
    req.admin = admin;
    return next();
  } catch (err) {
    return next(err);
  }
}

function requirePermission(permissionCode) {
  return (req, _res, next) => {
    if (!req.admin) return next(new AuthError());
    const perms = req.admin.permissions || [];
    if (req.admin.roleSlug === 'super_admin' || perms.includes(permissionCode)) {
      return next();
    }
    return next(new ForbiddenError(`Missing required permission: ${permissionCode}`));
  };
}

module.exports = { requireAuth, requirePermission, loadSessionAdmin, setSessionLoaderForTest };
