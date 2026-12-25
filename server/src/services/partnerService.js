'use strict';

const { PostgresDataRepository } = require('../repositories/PostgresDataRepository');
const { toPaise } = require('../utils/money');
const { ValidationError, NotFoundError, ConflictError } = require('../utils/errors');
const { assertRequired, assertPhone, assertEmail, assertDate, assertNonNegative } = require('../utils/validate');
const { logAudit } = require('./auditService');

const repo = new PostgresDataRepository();

// ---------- Freelancers ----------
async function listFreelancers(opts) {
  const res = await repo.findMany('freelancers', opts);
  for (const f of res.rows) {
    const [skills, blackouts, assignments] = await Promise.all([
      repo.exec('SELECT skill FROM freelancer_skills WHERE freelancer_id = $1', [f.id]),
      repo.exec('SELECT * FROM freelancer_availability WHERE freelancer_id = $1 ORDER BY start_date', [f.id]),
      repo.exec('SELECT * FROM freelancer_assignments WHERE freelancer_id = $1 AND deleted_at IS NULL ORDER BY start_date DESC', [f.id])
    ]);
    f.skills = skills.rows.map(s => s.skill);
    f.availability = blackouts.rows;
    f.assignments = assignments.rows;
  }
  return res;
}

async function createFreelancer(data, actorAdminId) {
  assertRequired(data.name, 'Name');
  assertPhone(data.phone);
  assertEmail(data.email);
  assertNonNegative(data.defaultRate || 0, 'Default rate');

  return repo.withTransaction(async client => {
    const row = await repo.create('freelancers', {
      external_ref: data.externalRef || null,
      name: data.name.trim(),
      specialty: (data.specialty || 'Photographer').trim(),
      phone: data.phone.trim(),
      email: (data.email || '').trim(),
      city: (data.city || 'Salem').trim(),
      default_rate_paise: toPaise(data.defaultRate || 0),
      rate_unit: data.rateUnit || 'per day',
      status: data.status || 'Available',
      notes: (data.notes || '').trim()
    }, client);

    const skills = Array.isArray(data.skills) ? data.skills : [row.specialty];
    for (const sk of skills.filter(Boolean)) {
      await client.query(
        'INSERT INTO freelancer_skills (freelancer_id, skill) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [row.id, String(sk).trim()]
      );
    }

    await logAudit({ actorAdminId, actionType: 'create', entityType: 'freelancer', entityId: row.id, message: `Added freelancer ${row.name}` }, client);
    return row;
  });
}

async function addFreelancerBlackout(freelancerId, { startDate, endDate, reason = 'Unavailable' }, actorAdminId) {
  assertDate(startDate, 'Start date');
  const end = endDate || startDate;
  assertDate(end, 'End date');
  if (end < startDate) throw new ValidationError('End date cannot precede start date.');

  return repo.withTransaction(async client => {
    const f = await repo.findById('freelancers', freelancerId, client);
    if (!f) throw new NotFoundError('Freelancer not found.');
    const res = await client.query(
      `INSERT INTO freelancer_availability (freelancer_id, start_date, end_date, kind, reason)
       VALUES ($1, $2, $3, 'Blackout', $4) RETURNING *`,
      [freelancerId, startDate, end, String(reason).trim()]
    );
    await logAudit({ actorAdminId, actionType: 'availability', entityType: 'freelancer', entityId: freelancerId, message: `Added blackout ${startDate}..${end} for ${f.name}` }, client);
    return res.rows[0];
  });
}

async function assignFreelancer(freelancerId, { eventId, startDate, endDate, role, agreedRate, deliverables = '' }, actorAdminId) {
  assertRequired(eventId, 'Event');
  assertDate(startDate, 'Start date');
  const end = endDate || startDate;
  assertDate(end, 'End date');
  if (end < startDate) throw new ValidationError('End date cannot precede start date.');
  assertNonNegative(agreedRate ?? 0, 'Agreed rate');

  return repo.withTransaction(async client => {
    // Lock freelancer row to serialize concurrent assignment checks
    const fRes = await client.query('SELECT * FROM freelancers WHERE id = $1 AND deleted_at IS NULL FOR UPDATE', [freelancerId]);
    if (!fRes.rows.length) throw new NotFoundError('Freelancer not found.');
    const f = fRes.rows[0];
    if (f.status === 'Inactive') throw new ConflictError(`${f.name} is currently Inactive.`);

    const ev = await repo.findById('events', eventId, client);
    if (!ev) throw new NotFoundError('Event not found.');

    // Check blackout overlap
    const blkRes = await client.query(
      `SELECT * FROM freelancer_availability
       WHERE freelancer_id = $1 AND kind = 'Blackout'
         AND daterange(start_date, end_date, '[]') && daterange($2::date, $3::date, '[]')`,
      [freelancerId, startDate, end]
    );
    if (blkRes.rows.length) {
      throw new ConflictError(`Freelancer unavailable (${blkRes.rows[0].reason}) during ${startDate}..${end}.`);
    }

    // Check overlapping assignments (plus PostgreSQL EXCLUDE USING gist backs this up at DB level)
    const ovRes = await client.query(
      `SELECT fa.*, e.name AS event_name FROM freelancer_assignments fa
       JOIN events e ON e.id = fa.event_id
       WHERE fa.freelancer_id = $1
         AND fa.status IN ('Assigned', 'In Progress')
         AND fa.deleted_at IS NULL
         AND daterange(fa.start_date, fa.end_date, '[]') && daterange($2::date, $3::date, '[]')`,
      [freelancerId, startDate, end]
    );
    if (ovRes.rows.length) {
      throw new ConflictError(`Overlapping assignment with "${ovRes.rows[0].event_name}".`);
    }

    const ratePaise = agreedRate !== undefined ? toPaise(agreedRate) : f.default_rate_paise;
    const assignRes = await client.query(
      `INSERT INTO freelancer_assignments (freelancer_id, event_id, start_date, end_date, role, agreed_rate_paise, deliverables)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [freelancerId, eventId, startDate, end, role || f.specialty, ratePaise, deliverables]
    );
    await logAudit({ actorAdminId, actionType: 'assign', entityType: 'freelancer', entityId: freelancerId, message: `Assigned ${f.name} to ${ev.name}` }, client);
    return assignRes.rows[0];
  });
}

async function completeFreelancerAssignment(assignmentId, actorAdminId) {
  return repo.withTransaction(async client => {
    const res = await client.query(
      `UPDATE freelancer_assignments SET status = 'Completed', completed_at = NOW(), updated_at = NOW()
       WHERE id = $1 AND deleted_at IS NULL RETURNING *`,
      [assignmentId]
    );
    if (!res.rows.length) throw new NotFoundError('Assignment not found.');
    await logAudit({ actorAdminId, actionType: 'complete', entityType: 'freelancer_assignment', entityId: assignmentId, message: 'Marked freelancer work completed' }, client);
    return res.rows[0];
  });
}

// ---------- Editors ----------
async function listEditors(opts) { return repo.findMany('editors', opts); }

async function createEditor(data, actorAdminId) {
  assertRequired(data.name, 'Name');
  assertPhone(data.phone);
  return repo.withTransaction(async client => {
    const row = await repo.create('editors', {
      external_ref: data.externalRef || null,
      name: data.name.trim(),
      specialty: (data.specialty || 'Video Editor').trim(),
      phone: data.phone.trim(),
      email: (data.email || '').trim(),
      city: (data.city || 'Salem').trim(),
      default_rate_paise: toPaise(data.defaultRate || 0),
      rate_unit: data.rateUnit || 'per project',
      status: data.status || 'Available',
      notes: (data.notes || '').trim()
    }, client);
    await logAudit({ actorAdminId, actionType: 'create', entityType: 'editor', entityId: row.id, message: `Added editor ${row.name}` }, client);
    return row;
  });
}

async function assignEditor(editorId, { eventId, startDate, endDate, role = 'Editing', agreedRate, deliverables = '' }, actorAdminId) {
  assertDate(startDate, 'Start date');
  const end = endDate || startDate;
  return repo.withTransaction(async client => {
    const ed = await repo.findById('editors', editorId, client);
    if (!ed) throw new NotFoundError('Editor not found.');
    const ev = await repo.findById('events', eventId, client);
    if (!ev) throw new NotFoundError('Event not found.');
    const ratePaise = agreedRate !== undefined ? toPaise(agreedRate) : ed.default_rate_paise;
    const res = await client.query(
      `INSERT INTO editor_assignments (editor_id, event_id, start_date, end_date, role, agreed_rate_paise, deliverables)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [editorId, eventId, startDate, end, role, ratePaise, deliverables]
    );
    await logAudit({ actorAdminId, actionType: 'assign', entityType: 'editor', entityId: editorId, message: `Assigned editor ${ed.name} to ${ev.name}` }, client);
    return res.rows[0];
  });
}

// ---------- Vendors ----------
async function listVendors(opts) { return repo.findMany('vendors', opts); }

async function createVendor(data, actorAdminId) {
  assertRequired(data.name, 'Name');
  assertPhone(data.phone);
  return repo.withTransaction(async client => {
    const row = await repo.create('vendors', {
      external_ref: data.externalRef || null,
      name: data.name.trim(),
      specialty: (data.specialty || 'Printing').trim(),
      phone: data.phone.trim(),
      email: (data.email || '').trim(),
      city: (data.city || 'Salem').trim(),
      default_rate_paise: toPaise(data.defaultRate || 0),
      rate_unit: data.rateUnit || 'per event',
      status: data.status || 'Available',
      notes: (data.notes || '').trim()
    }, client);
    await logAudit({ actorAdminId, actionType: 'create', entityType: 'vendor', entityId: row.id, message: `Added vendor ${row.name}` }, client);
    return row;
  });
}

async function createVendorOrder(vendorId, { eventId, orderDate, dueDate, description, agreedRate }, actorAdminId) {
  assertRequired(description, 'Order description');
  assertDate(orderDate, 'Order date');
  const due = dueDate || orderDate;
  return repo.withTransaction(async client => {
    const v = await repo.findById('vendors', vendorId, client);
    if (!v) throw new NotFoundError('Vendor not found.');
    const ev = await repo.findById('events', eventId, client);
    if (!ev) throw new NotFoundError('Event not found.');
    const res = await client.query(
      `INSERT INTO vendor_orders (vendor_id, event_id, order_date, due_date, description, agreed_rate_paise)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [vendorId, eventId, orderDate, due, description.trim(), agreedRate !== undefined ? toPaise(agreedRate) : v.default_rate_paise]
    );
    await logAudit({ actorAdminId, actionType: 'order', entityType: 'vendor', entityId: vendorId, message: `Created vendor order for ${v.name}` }, client);
    return res.rows[0];
  });
}

module.exports = {
  listFreelancers, createFreelancer, addFreelancerBlackout, assignFreelancer, completeFreelancerAssignment,
  listEditors, createEditor, assignEditor,
  listVendors, createVendor, createVendorOrder
};
