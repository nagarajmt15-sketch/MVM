'use strict';

const { PostgresDataRepository } = require('../repositories/PostgresDataRepository');
const { query } = require('../db/pool');
const { ValidationError, NotFoundError, ConflictError } = require('../utils/errors');
const { assertRequired, assertPositive } = require('../utils/validate');
const { logAudit } = require('./auditService');

const repo = new PostgresDataRepository();

// ---------- Photo Management (Immutable Originals + QC Gate) ----------
async function listPhotoAssets(opts) { return repo.findMany('photo_assets', opts); }

async function registerPhotoAsset(data, actorAdminId) {
  assertRequired(data.eventId, 'Event');
  assertRequired(data.originalFilename, 'Original filename');
  assertPositive(data.fileSizeMb || 1, 'File size');

  return repo.withTransaction(async client => {
    const ev = await repo.findById('events', data.eventId, client);
    if (!ev) throw new NotFoundError('Event not found.');
    const origName = data.originalFilename.trim();
    const format = String(data.format || 'RAW').toUpperCase();
    const storagePath = (data.storagePath || `/originals/${ev.id}/${origName}`).trim();
    const checksum = (data.checksum || `sha_${Date.now().toString(36)}`).trim();
    const v1 = [{ version: 1, label: 'Original (Immutable)', stage: 'Original', filename: origName, storage_path: storagePath, created_at: new Date().toISOString() }];

    const row = await repo.create('photo_assets', {
      external_ref: data.externalRef || null,
      event_id: ev.id,
      client_id: ev.client_id,
      original_filename: origName,
      format,
      file_size_mb: Number(data.fileSizeMb || 0),
      resolution: (data.resolution || '').trim(),
      camera: (data.camera || '').trim(),
      lens: (data.lens || '').trim(),
      shot_date: data.shotDate || null,
      storage_path: storagePath,
      checksum,
      locked_original: true,
      current_version: 1,
      versions: JSON.stringify(v1)
    }, client);

    await logAudit({ actorAdminId, actionType: 'photo_register', entityType: 'photo_asset', entityId: row.id, message: `Registered original ${origName}` }, client);
    return row;
  });
}

async function addPhotoVersion(assetId, { stage = 'Edited', filename, storagePath, notes = '' }, actorAdminId) {
  return repo.withTransaction(async client => {
    const res = await client.query('SELECT * FROM photo_assets WHERE id = $1 FOR UPDATE', [assetId]);
    if (!res.rows.length) throw new NotFoundError('Photo asset not found.');
    const asset = res.rows[0];
    const nextVer = Number(asset.current_version) + 1;
    const nextName = String(filename || `${asset.original_filename.replace(/\.[^.]+$/, '')}_v${nextVer}.JPG`).trim();
    const nextPath = String(storagePath || `/edits/${asset.event_id}/${nextName}`).trim();

    if (nextName.toLowerCase() === asset.original_filename.toLowerCase() || nextPath.toLowerCase() === asset.storage_path.toLowerCase()) {
      throw new ConflictError('Cannot overwrite original file. Provide a distinct filename and path.');
    }

    const versions = Array.isArray(asset.versions) ? [...asset.versions] : [];
    versions.push({ version: nextVer, label: `${stage} v${nextVer}`, stage, filename: nextName, storage_path: nextPath, notes, created_at: new Date().toISOString() });

    const updated = await repo.update('photo_assets', assetId, { current_version: nextVer, versions: JSON.stringify(versions) }, client);
    await logAudit({ actorAdminId, actionType: 'photo_version', entityType: 'photo_asset', entityId: assetId, message: `Added ${stage} v${nextVer} for ${asset.original_filename}` }, client);
    return updated;
  });
}

async function createPhotoSelection(eventId, { assetIds, note = '' }, actorAdminId) {
  if (!Array.isArray(assetIds) || !assetIds.length) throw new ValidationError('Select at least one photo asset.');
  return repo.withTransaction(async client => {
    const ev = await repo.findById('events', eventId, client);
    if (!ev) throw new NotFoundError('Event not found.');

    const checkRes = await client.query('SELECT id FROM photo_assets WHERE event_id = $1 AND id = ANY($2::uuid[])', [eventId, assetIds]);
    if (checkRes.rows.length !== [...new Set(assetIds)].length) {
      throw new ValidationError('All selected assets must belong to the target event.');
    }

    const verRes = await client.query('SELECT COALESCE(MAX(version_number), 0)::int AS max_v FROM photo_selections WHERE event_id = $1', [eventId]);
    const nextVer = verRes.rows[0].max_v + 1;

    const selRes = await client.query(
      `INSERT INTO photo_selections (event_id, client_id, version_number, asset_ids, status, note)
       VALUES ($1, $2, $3, $4::jsonb, 'Submitted', $5) RETURNING *`,
      [eventId, ev.client_id, nextVer, JSON.stringify([...new Set(assetIds)]), note]
    );
    await logAudit({ actorAdminId, actionType: 'photo_selection', entityType: 'photo_selection', entityId: selRes.rows[0].id, message: `Saved selection v${nextVer}` }, client);
    return selRes.rows[0];
  });
}

async function setEditingQcAndDeliver(eventId, { editorId, qcStatus, qcNotes, deliver, deliveryUrl }, actorAdminId) {
  return repo.withTransaction(async client => {
    const ev = await repo.findById('events', eventId, client);
    if (!ev) throw new NotFoundError('Event not found.');

    let taskRes = await client.query('SELECT * FROM editing_tasks WHERE event_id = $1 ORDER BY created_at DESC LIMIT 1 FOR UPDATE', [eventId]);
    let task = taskRes.rows[0];
    if (!task) {
      task = (await client.query(
        'INSERT INTO editing_tasks (event_id, client_id, editor_id, stage, qc_status) VALUES ($1, $2, $3, $4, $5) RETURNING *',
        [eventId, ev.client_id, editorId || null, 'Ingested', 'Pending']
      )).rows[0];
    }

    if (editorId !== undefined) {
      task = (await client.query("UPDATE editing_tasks SET editor_id = $1, stage = 'Editing', updated_at = NOW() WHERE id = $2 RETURNING *", [editorId, task.id])).rows[0];
    }
    if (qcStatus !== undefined) {
      const stage = qcStatus === 'Approved' ? 'Approved' : 'QC Review';
      task = (await client.query('UPDATE editing_tasks SET qc_status = $1, qc_notes = $2, stage = $3, updated_at = NOW() WHERE id = $4 RETURNING *', [qcStatus, qcNotes || '', stage, task.id])).rows[0];
    }

    let deliverable = null;
    if (deliver) {
      if (task.qc_status !== 'Approved') {
        throw new ConflictError('Quality approval (QC Approved) is required before final delivery.');
      }
      assertRequired(deliveryUrl, 'Delivery URL');
      deliverable = (await client.query(
        `INSERT INTO deliverables (event_id, client_id, editing_task_id, kind, delivery_url, status, delivered_by)
         VALUES ($1, $2, $3, 'Photo Gallery', $4, 'Delivered', $5) RETURNING *`,
        [eventId, ev.client_id, task.id, deliveryUrl.trim(), actorAdminId]
      )).rows[0];
      task = (await client.query("UPDATE editing_tasks SET stage = 'Delivered', updated_at = NOW() WHERE id = $1 RETURNING *", [task.id])).rows[0];
    }

    await logAudit({ actorAdminId, actionType: 'photo_workflow', entityType: 'editing_task', entityId: task.id, message: `Updated photo workflow (${task.stage} / ${task.qc_status})` }, client);
    return { task, deliverable };
  });
}

// ---------- Communication ----------
async function getCommunicationLogs(limit = 50) {
  const res = await query('SELECT * FROM communication_logs ORDER BY created_at DESC LIMIT $1', [Math.min(200, Math.max(1, limit))]);
  return res.rows;
}

async function upsertCommunicationPreference(clientId, prefs, actorAdminId) {
  const res = await query(
    `INSERT INTO communication_preferences (client_id, allow_email, allow_whatsapp, allow_sms, updated_at)
     VALUES ($1, $2, $3, $4, NOW())
     ON CONFLICT (client_id) DO UPDATE
       SET allow_email = EXCLUDED.allow_email,
           allow_whatsapp = EXCLUDED.allow_whatsapp,
           allow_sms = EXCLUDED.allow_sms,
           updated_at = NOW()
     RETURNING *`,
    [clientId, prefs.allowEmail !== false, prefs.allowWhatsapp !== false, !!prefs.allowSms]
  );
  await logAudit({ actorAdminId, actionType: 'comm_pref', entityType: 'client', entityId: clientId, message: 'Updated communication preferences' });
  return res.rows[0];
}

// ---------- Archive Eligibility & Backups ----------
async function checkArchiveEligibility(eventId) {
  const ev = await repo.findById('events', eventId);
  if (!ev) throw new NotFoundError('Event not found.');

  const [invRes, delRes] = await Promise.all([
    query("SELECT COUNT(*)::int AS unsettled FROM invoices WHERE event_id = $1 AND deleted_at IS NULL AND status IN ('Issued', 'Partially Paid')", [eventId]),
    query("SELECT COUNT(*)::int AS delivered FROM deliverables WHERE event_id = $1 AND status = 'Delivered'", [eventId])
  ]);

  const reasons = [];
  if (ev.status !== 'Completed') reasons.push('Event status must be Completed.');
  if (invRes.rows[0].unsettled > 0) reasons.push('All linked invoices must be Paid or Void.');
  if (delRes.rows[0].delivered === 0) reasons.push('At least one final deliverable must be marked Delivered.');

  return { eventId, eligible: reasons.length === 0, reasons };
}

async function createArchiveJob(eventId, retentionUntil, actorAdminId) {
  const elig = await checkArchiveEligibility(eventId);
  if (!elig.eligible) throw new ConflictError(`Event is not eligible for archive: ${elig.reasons.join(' ')}`);

  return repo.withTransaction(async client => {
    const jobRes = await client.query(
      `INSERT INTO archive_jobs (event_id, status, retention_until, initiated_by)
       VALUES ($1, 'Archived', $2, $3) RETURNING *`,
      [eventId, retentionUntil || null, actorAdminId]
    );
    await client.query("UPDATE events SET status = 'Archived', updated_at = NOW() WHERE id = $1", [eventId]);
    await logAudit({ actorAdminId, actionType: 'archive', entityType: 'event', entityId: eventId, message: 'Archived completed event' }, client);
    return jobRes.rows[0];
  });
}

// ---------- Reports ----------
async function getReportsSummary() {
  const [finRes, evProfitRes, logsRes] = await Promise.all([
    query(`
      SELECT
        COALESCE((SELECT SUM(total_paise) FROM events WHERE deleted_at IS NULL), 0)::bigint AS total_booked_paise,
        COALESCE((SELECT SUM(amount_paise) FROM payments), 0)::bigint AS total_received_paise,
        COALESCE((SELECT SUM(amount_paise) FROM expenses WHERE deleted_at IS NULL), 0)::bigint AS total_expenses_paise,
        COALESCE((SELECT SUM(paid_paise) FROM freelancer_assignments WHERE deleted_at IS NULL), 0)::bigint AS freelancer_paid_paise,
        COALESCE((SELECT SUM(paid_paise) FROM editor_assignments WHERE deleted_at IS NULL), 0)::bigint AS editor_paid_paise,
        COALESCE((SELECT SUM(paid_paise) FROM vendor_orders WHERE deleted_at IS NULL), 0)::bigint AS vendor_paid_paise
    `),
    query(`
      SELECT
        e.id, e.name, e.event_date, e.status, e.total_paise,
        COALESCE((SELECT SUM(p.amount_paise) FROM payments p WHERE p.event_id = e.id), 0)::bigint AS received_paise,
        COALESCE((SELECT SUM(ex.amount_paise) FROM expenses ex WHERE ex.event_id = e.id AND ex.deleted_at IS NULL), 0)::bigint AS expenses_paise,
        COALESCE((SELECT SUM(fa.paid_paise) FROM freelancer_assignments fa WHERE fa.event_id = e.id AND fa.deleted_at IS NULL), 0)::bigint AS partner_paid_paise
      FROM events e
      WHERE e.deleted_at IS NULL
      ORDER BY e.event_date DESC
      LIMIT 50
    `),
    query('SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT 50')
  ]);

  const f = finRes.rows[0];
  const payouts = Number(f.freelancer_paid_paise) + Number(f.editor_paid_paise) + Number(f.vendor_paid_paise);
  return {
    finance: {
      totalBookedPaise: Number(f.total_booked_paise),
      totalReceivedPaise: Number(f.total_received_paise),
      totalOutstandingPaise: Math.max(0, Number(f.total_booked_paise) - Number(f.total_received_paise)),
      totalExpensesPaise: Number(f.total_expenses_paise),
      totalPartnerPayoutsPaise: payouts,
      netCashflowPaise: Number(f.total_received_paise) - Number(f.total_expenses_paise) - payouts
    },
    eventProfitability: evProfitRes.rows.map(r => ({
      ...r,
      profit_paise: Number(r.received_paise) - Number(r.expenses_paise) - Number(r.partner_paid_paise)
    })),
    recentActivity: logsRes.rows
  };
}

module.exports = {
  listPhotoAssets, registerPhotoAsset, addPhotoVersion, createPhotoSelection, setEditingQcAndDeliver,
  getCommunicationLogs, upsertCommunicationPreference,
  checkArchiveEligibility, createArchiveJob,
  getReportsSummary
};
