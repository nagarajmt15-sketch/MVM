'use strict';

const { query } = require('../db/pool');

async function logAudit({ actorAdminId = null, actionType, entityType, entityId = '', message, metadata = {} }, client = null) {
  const exec = client ? (sql, p) => client.query(sql, p) : query;
  await exec(
    `INSERT INTO activity_logs (actor_admin_id, action_type, entity_type, entity_id, message, metadata)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [actorAdminId, actionType, entityType, String(entityId || ''), message, JSON.stringify(metadata || {})]
  );
}

module.exports = { logAudit };
