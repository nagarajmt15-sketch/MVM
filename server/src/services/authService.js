'use strict';

const crypto = require('crypto');
const env = require('../config/env');
const { query, withTransaction } = require('../db/pool');
const { hashPassword, verifyPassword, generateToken, hashToken } = require('../utils/crypto');
const { ValidationError, AuthError, ForbiddenError, ConflictError, NotFoundError } = require('../utils/errors');
const { assertRequired, assertEmail } = require('../utils/validate');
const { logAudit } = require('./auditService');

let runtimeSetupToken = '';

function getOrCreateSetupToken() {
  if (env.setupBootstrapToken) return env.setupBootstrapToken;
  if (!runtimeSetupToken) {
    runtimeSetupToken = generateToken(24);
  }
  return runtimeSetupToken;
}

function timingSafeEqualStr(a, b) {
  const ba = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

async function getSetupStatus() {
  const res = await query('SELECT COUNT(*)::int AS count FROM administrators');
  const adminCount = res.rows[0].count;
  const rolesRes = await query('SELECT id, slug, name, description, responsibilities FROM roles ORDER BY slug');
  return {
    initialized: adminCount > 0,
    adminCount,
    requiredAdmins: 4,
    roles: rolesRes.rows
  };
}

/**
 * First-run setup for 4 distinct administrator accounts.
 * Requires SETUP_BOOTSTRAP_TOKEN (env or server startup token) and explicit unique passwords.
 */
async function setupInitialAdmins({ setupToken, admins }) {
  const expectedToken = getOrCreateSetupToken();
  if (!setupToken || !timingSafeEqualStr(setupToken, expectedToken)) {
    throw new ForbiddenError('Invalid first-run setup token.');
  }
  if (!Array.isArray(admins) || admins.length !== 4) {
    throw new ValidationError('Exactly 4 unique administrator accounts are required for initial setup.');
  }

  const seenEmails = new Set();
  for (const item of admins) {
    assertRequired(item.fullName, 'Full name');
    assertEmail(item.email, 'Email', { required: true });
    const email = item.email.trim().toLowerCase();
    if (seenEmails.has(email)) throw new ValidationError(`Duplicate administrator email: ${email}`);
    seenEmails.add(email);
    if (String(item.password || '').length < 10) {
      throw new ValidationError(`Password for ${email} must be at least 10 characters.`);
    }
  }

  return withTransaction(async client => {
    const existing = await client.query('SELECT COUNT(*)::int AS count FROM administrators');
    if (existing.rows[0].count > 0) {
      throw new ConflictError('Administrators are already initialized.');
    }

    const rolesRes = await client.query('SELECT id, slug FROM roles');
    const roleBySlug = new Map(rolesRes.rows.map(r => [r.slug, r.id]));
    const created = [];

    for (const item of admins) {
      const slug = item.roleSlug || 'studio_manager';
      const roleId = roleBySlug.get(slug);
      if (!roleId) throw new ValidationError(`Unknown role slug: ${slug}`);

      const pwHash = hashPassword(item.password);
      const res = await client.query(
        `INSERT INTO administrators (email, full_name, password_hash, role_id, job_title, responsibilities, is_active)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, TRUE)
         RETURNING id, email, full_name, job_title, responsibilities, is_active, created_at`,
        [
          item.email.trim().toLowerCase(),
          item.fullName.trim(),
          pwHash,
          roleId,
          String(item.jobTitle || slug).trim(),
          JSON.stringify(Array.isArray(item.responsibilities) ? item.responsibilities : [])
        ]
      );
      created.push({ ...res.rows[0], roleSlug: slug });
    }

    await logAudit({
      actionType: 'setup',
      entityType: 'administrators',
      message: 'Initialized 4 administrator accounts'
    }, client);

    return created;
  });
}

async function login({ email, password, ipAddress = '', userAgent = '' }) {
  assertEmail(email, 'Email', { required: true });
  assertRequired(password, 'Password');
  const normEmail = email.trim().toLowerCase();

  const res = await query(
    `SELECT a.*, r.slug AS role_slug, r.name AS role_name
     FROM administrators a
     JOIN roles r ON r.id = a.role_id
     WHERE LOWER(a.email) = $1`,
    [normEmail]
  );
  if (!res.rows.length) throw new AuthError('Invalid email or password.');
  const admin = res.rows[0];
  if (!admin.is_active) throw new ForbiddenError('Administrator account is deactivated.');
  if (!verifyPassword(password, admin.password_hash)) {
    throw new AuthError('Invalid email or password.');
  }

  const rawToken = generateToken(32);
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + env.sessionTtlHours * 3600 * 1000);

  await withTransaction(async client => {
    await client.query(
      `INSERT INTO user_sessions (admin_id, token_hash, ip_address, user_agent, expires_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [admin.id, tokenHash, ipAddress, userAgent.slice(0, 250), expiresAt]
    );
    await client.query('UPDATE administrators SET last_login_at = NOW(), updated_at = NOW() WHERE id = $1', [admin.id]);
    await logAudit({
      actorAdminId: admin.id,
      actionType: 'login',
      entityType: 'session',
      entityId: admin.id,
      message: `${admin.full_name} signed in`
    }, client);
  });

  const permsRes = await query(
    `SELECT p.code FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id WHERE rp.role_id = $1`,
    [admin.role_id]
  );

  return {
    rawToken,
    expiresAt,
    admin: {
      id: admin.id,
      email: admin.email,
      fullName: admin.full_name,
      jobTitle: admin.job_title,
      responsibilities: admin.responsibilities,
      roleSlug: admin.role_slug,
      roleName: admin.role_name,
      permissions: permsRes.rows.map(r => r.code)
    }
  };
}

async function logout(sessionId, actorAdminId) {
  if (!sessionId) return;
  await withTransaction(async client => {
    await client.query('UPDATE user_sessions SET revoked_at = NOW() WHERE id = $1', [sessionId]);
    await logAudit({
      actorAdminId,
      actionType: 'logout',
      entityType: 'session',
      entityId: sessionId,
      message: 'Administrator signed out'
    }, client);
  });
}

async function changePassword(adminId, { currentPassword, newPassword }) {
  assertRequired(currentPassword, 'Current password');
  if (String(newPassword || '').length < 10) {
    throw new ValidationError('New password must be at least 10 characters.');
  }

  await withTransaction(async client => {
    const res = await client.query('SELECT id, password_hash, full_name FROM administrators WHERE id = $1', [adminId]);
    if (!res.rows.length) throw new NotFoundError('Administrator not found.');
    if (!verifyPassword(currentPassword, res.rows[0].password_hash)) {
      throw new AuthError('Current password is incorrect.');
    }
    const nextHash = hashPassword(newPassword);
    await client.query(
      'UPDATE administrators SET password_hash = $1, password_changed_at = NOW(), updated_at = NOW() WHERE id = $2',
      [nextHash, adminId]
    );
    // Revoke other active sessions on password change
    await client.query(
      'UPDATE user_sessions SET revoked_at = NOW() WHERE admin_id = $1 AND revoked_at IS NULL',
      [adminId]
    );
    await logAudit({
      actorAdminId: adminId,
      actionType: 'password_change',
      entityType: 'administrator',
      entityId: adminId,
      message: `${res.rows[0].full_name} changed password`
    }, client);
  });
}

async function listUsers() {
  const res = await query(
    `SELECT a.id, a.email, a.full_name, a.job_title, a.responsibilities, a.is_active,
            a.last_login_at, a.created_at, r.slug AS role_slug, r.name AS role_name
     FROM administrators a
     JOIN roles r ON r.id = a.role_id
     ORDER BY a.created_at ASC`
  );
  return res.rows;
}

async function updateUserStatus(targetId, isActive, actorAdminId) {
  if (targetId === actorAdminId && !isActive) {
    throw new ConflictError('You cannot deactivate your own active administrator account.');
  }
  return withTransaction(async client => {
    const res = await client.query(
      `UPDATE administrators SET is_active = $1, updated_at = NOW()
       WHERE id = $2
       RETURNING id, email, full_name, job_title, is_active`,
      [!!isActive, targetId]
    );
    if (!res.rows.length) throw new NotFoundError('Administrator not found.');
    if (!isActive) {
      await client.query('UPDATE user_sessions SET revoked_at = NOW() WHERE admin_id = $1 AND revoked_at IS NULL', [targetId]);
    }
    await logAudit({
      actorAdminId,
      actionType: 'status',
      entityType: 'administrator',
      entityId: targetId,
      message: `Administrator ${res.rows[0].email} ${isActive ? 'activated' : 'deactivated'}`
    }, client);
    return res.rows[0];
  });
}

async function updateUserRole(targetId, { roleSlug, jobTitle, responsibilities }, actorAdminId) {
  return withTransaction(async client => {
    const roleRes = await client.query('SELECT id, slug FROM roles WHERE slug = $1', [roleSlug]);
    if (!roleRes.rows.length) throw new ValidationError(`Invalid role: ${roleSlug}`);
    const res = await client.query(
      `UPDATE administrators
       SET role_id = $1,
           job_title = COALESCE($2, job_title),
           responsibilities = COALESCE($3::jsonb, responsibilities),
           updated_at = NOW()
       WHERE id = $4
       RETURNING id, email, full_name, job_title, responsibilities, is_active`,
      [roleRes.rows[0].id, jobTitle || null, responsibilities ? JSON.stringify(responsibilities) : null, targetId]
    );
    if (!res.rows.length) throw new NotFoundError('Administrator not found.');
    await logAudit({
      actorAdminId,
      actionType: 'role_update',
      entityType: 'administrator',
      entityId: targetId,
      message: `Updated role for ${res.rows[0].email} to ${roleSlug}`
    }, client);
    return { ...res.rows[0], roleSlug };
  });
}

module.exports = {
  getOrCreateSetupToken,
  getSetupStatus,
  setupInitialAdmins,
  login,
  logout,
  changePassword,
  listUsers,
  updateUserStatus,
  updateUserRole
};
