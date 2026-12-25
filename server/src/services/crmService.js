'use strict';

const { PostgresDataRepository } = require('../repositories/PostgresDataRepository');
const { toPaise, calcTotalsPaise } = require('../utils/money');
const { ValidationError, NotFoundError, ConflictError } = require('../utils/errors');
const { assertRequired, assertEmail, assertPhone, assertDate, assertNonNegative } = require('../utils/validate');
const { logAudit } = require('./auditService');
const env = require('../config/env');

const repo = new PostgresDataRepository();

async function nextSeqCode(prefix, table, col, client) {
  const yr = new Date().getFullYear();
  const res = await client.query(
    `SELECT COUNT(*)::int AS cnt FROM ${table} WHERE ${col} LIKE $1`,
    [`${prefix}-${yr}-%`]
  );
  return `${prefix}-${yr}-${String(res.rows[0].cnt + 1).padStart(3, '0')}`;
}

// ---------- Clients ----------
async function listClients(opts) {
  return repo.findMany('clients', opts);
}

async function getClient(id) {
  const row = await repo.findById('clients', id);
  if (!row) throw new NotFoundError('Client not found.');
  return row;
}

async function createClient(data, actorAdminId) {
  assertRequired(data.name, 'Name');
  assertPhone(data.phone);
  assertEmail(data.email);
  if (data.bookingDate) assertDate(data.bookingDate, 'Booking date');

  return repo.withTransaction(async client => {
    const row = await repo.create('clients', {
      external_ref: data.externalRef || null,
      name: data.name.trim(),
      phone: data.phone.trim(),
      email: (data.email || '').trim(),
      event_type: (data.eventType || 'Wedding').trim(),
      booking_date: data.bookingDate || null,
      notes: (data.notes || '').trim()
    }, client);
    await logAudit({ actorAdminId, actionType: 'create', entityType: 'client', entityId: row.id, message: `Added client ${row.name}` }, client);
    return row;
  });
}

async function updateClient(id, patch, actorAdminId) {
  if (patch.name !== undefined) assertRequired(patch.name, 'Name');
  if (patch.phone !== undefined) assertPhone(patch.phone);
  if (patch.email !== undefined) assertEmail(patch.email);

  return repo.withTransaction(async client => {
    const row = await repo.update('clients', id, {
      name: patch.name !== undefined ? patch.name.trim() : undefined,
      phone: patch.phone !== undefined ? patch.phone.trim() : undefined,
      email: patch.email !== undefined ? patch.email.trim() : undefined,
      event_type: patch.eventType !== undefined ? patch.eventType.trim() : undefined,
      booking_date: patch.bookingDate,
      notes: patch.notes
    }, client);
    if (!row) throw new NotFoundError('Client not found.');
    await logAudit({ actorAdminId, actionType: 'update', entityType: 'client', entityId: id, message: `Updated client ${row.name}` }, client);
    return row;
  });
}

async function deleteClient(id, actorAdminId) {
  return repo.withTransaction(async client => {
    const dep = await client.query(
      'SELECT COUNT(*)::int AS cnt FROM events WHERE client_id = $1 AND deleted_at IS NULL',
      [id]
    );
    if (dep.rows[0].cnt > 0) {
      throw new ConflictError(`Cannot delete client with ${dep.rows[0].cnt} active event(s).`);
    }
    const ok = await repo.softDelete('clients', id, client);
    if (!ok) throw new NotFoundError('Client not found.');
    await logAudit({ actorAdminId, actionType: 'delete', entityType: 'client', entityId: id, message: 'Soft-deleted client' }, client);
    return true;
  });
}

// ---------- Enquiries ----------
async function listEnquiries(opts) { return repo.findMany('enquiries', opts); }

async function createEnquiry(data, actorAdminId) {
  assertRequired(data.name, 'Name');
  assertPhone(data.phone);
  assertEmail(data.email);
  assertDate(data.eventDate, 'Event date');
  assertNonNegative(data.budget || 0, 'Budget');

  return repo.withTransaction(async client => {
    const row = await repo.create('enquiries', {
      external_ref: data.externalRef || null,
      client_id: data.clientId || null,
      name: data.name.trim(),
      phone: data.phone.trim(),
      email: (data.email || '').trim(),
      event_type: (data.eventType || 'Wedding').trim(),
      event_date: data.eventDate,
      location: (data.location || 'Salem').trim(),
      source: (data.source || 'Walk-in').trim(),
      budget_paise: toPaise(data.budget || 0),
      status: data.status || 'New',
      notes: (data.notes || '').trim()
    }, client);
    await logAudit({ actorAdminId, actionType: 'create', entityType: 'enquiry', entityId: row.id, message: `New enquiry from ${row.name}` }, client);
    return row;
  });
}

async function updateEnquiry(id, patch, actorAdminId) {
  return repo.withTransaction(async client => {
    const row = await repo.update('enquiries', id, {
      name: patch.name,
      phone: patch.phone,
      email: patch.email,
      status: patch.status,
      budget_paise: patch.budget !== undefined ? toPaise(patch.budget) : undefined,
      notes: patch.notes
    }, client);
    if (!row) throw new NotFoundError('Enquiry not found.');
    await logAudit({ actorAdminId, actionType: 'update', entityType: 'enquiry', entityId: id, message: `Updated enquiry ${row.name}` }, client);
    return row;
  });
}

// ---------- Packages (Versioned) ----------
async function listPackages(opts) {
  const res = await repo.findMany('packages', opts);
  for (const pkg of res.rows) {
    const vRes = await repo.exec(
      `SELECT pv.*, COALESCE(json_agg(pi ORDER BY pi.sort_order) FILTER (WHERE pi.id IS NOT NULL), '[]'::json) AS items
       FROM package_versions pv
       LEFT JOIN package_items pi ON pi.package_version_id = pv.id
       WHERE pv.package_id = $1
       GROUP BY pv.id
       ORDER BY pv.version_number DESC`,
      [pkg.id]
    );
    pkg.versions = vRes.rows;
  }
  return res;
}

async function createPackage(data, actorAdminId) {
  assertRequired(data.name, 'Package name');
  assertNonNegative(data.basePrice, 'Base price');
  const deliverables = Array.isArray(data.items)
    ? data.items
    : (Array.isArray(data.deliverables) ? data.deliverables.map(l => ({ label: l, qty: 1, unitPrice: 0 })) : []);

  return repo.withTransaction(async client => {
    const pkg = await repo.create('packages', {
      external_ref: data.externalRef || null,
      name: data.name.trim(),
      category: (data.category || 'Wedding').trim(),
      current_version: 1,
      is_active: data.isActive === undefined ? true : !!data.isActive
    }, client);

    const verRes = await client.query(
      `INSERT INTO package_versions (package_id, version_number, name, category, base_price_paise, tax_pct, tax_rule_version, description, created_by)
       VALUES ($1, 1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [pkg.id, pkg.name, pkg.category, toPaise(data.basePrice), Number(data.taxPct ?? env.defaultTaxPct), env.taxRuleVersion, (data.description || '').trim(), actorAdminId]
    );
    const ver = verRes.rows[0];

    for (let i = 0; i < deliverables.length; i++) {
      const it = deliverables[i];
      await client.query(
        'INSERT INTO package_items (package_version_id, label, qty, unit_price_paise, sort_order) VALUES ($1, $2, $3, $4, $5)',
        [ver.id, String(it.label || it).trim(), Math.max(1, Number(it.qty) || 1), toPaise(it.unitPrice || 0), i]
      );
    }

    await logAudit({ actorAdminId, actionType: 'create', entityType: 'package', entityId: pkg.id, message: `Created package ${pkg.name} v1` }, client);
    return { ...pkg, latestVersion: ver };
  });
}

async function createPackageVersion(packageId, data, actorAdminId) {
  assertRequired(data.name, 'Package name');
  assertNonNegative(data.basePrice, 'Base price');

  return repo.withTransaction(async client => {
    const pkg = await repo.findById('packages', packageId, client);
    if (!pkg) throw new NotFoundError('Package not found.');
    const nextVer = pkg.current_version + 1;

    await repo.update('packages', packageId, {
      name: data.name.trim(),
      category: (data.category || pkg.category).trim(),
      current_version: nextVer
    }, client);

    const verRes = await client.query(
      `INSERT INTO package_versions (package_id, version_number, name, category, base_price_paise, tax_pct, tax_rule_version, description, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [packageId, nextVer, data.name.trim(), (data.category || pkg.category).trim(), toPaise(data.basePrice), Number(data.taxPct ?? env.defaultTaxPct), env.taxRuleVersion, (data.description || '').trim(), actorAdminId]
    );
    const ver = verRes.rows[0];
    const items = Array.isArray(data.items)
      ? data.items
      : (Array.isArray(data.deliverables) ? data.deliverables.map(l => ({ label: l, qty: 1, unitPrice: 0 })) : []);
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      await client.query(
        'INSERT INTO package_items (package_version_id, label, qty, unit_price_paise, sort_order) VALUES ($1, $2, $3, $4, $5)',
        [ver.id, String(it.label || it).trim(), Math.max(1, Number(it.qty) || 1), toPaise(it.unitPrice || 0), i]
      );
    }

    await logAudit({ actorAdminId, actionType: 'version', entityType: 'package', entityId: packageId, message: `Updated package ${data.name.trim()} to v${nextVer}` }, client);
    return { ...pkg, current_version: nextVer, latestVersion: ver };
  });
}

// ---------- Quotations & Atomic Booking Conversion ----------
async function listQuotations(opts) {
  const res = await repo.findMany('quotations', opts);
  for (const q of res.rows) {
    const [itemsRes, histRes] = await Promise.all([
      repo.exec('SELECT * FROM quotation_items WHERE quotation_id = $1 ORDER BY sort_order', [q.id]),
      repo.exec('SELECT * FROM quotation_versions WHERE quotation_id = $1 ORDER BY revision_number DESC', [q.id])
    ]);
    q.items = itemsRes.rows;
    q.history = histRes.rows;
  }
  return res;
}

async function createQuotation(data, actorAdminId) {
  assertDate(data.eventDate, 'Event date');
  const items = Array.isArray(data.items) ? data.items : [];
  if (!items.length) throw new ValidationError('Quotation requires at least one line item.');

  return repo.withTransaction(async client => {
    let pkgVer = null;
    if (data.packageId) {
      const pvRes = await client.query(
        `SELECT pv.*, p.name AS pkg_name
         FROM package_versions pv
         JOIN packages p ON p.id = pv.package_id
         WHERE pv.package_id = $1
         ORDER BY pv.version_number DESC LIMIT 1`,
        [data.packageId]
      );
      pkgVer = pvRes.rows[0] || null;
    }

    const totals = calcTotalsPaise(items, toPaise(data.discount || 0), data.taxPct ?? env.defaultTaxPct, env.taxRuleVersion);
    const quoteNumber = data.quoteNumber || await nextSeqCode('QT', 'quotations', 'quote_number', client);

    const q = await repo.create('quotations', {
      external_ref: data.externalRef || null,
      quote_number: quoteNumber,
      enquiry_id: data.enquiryId || null,
      client_id: data.clientId || null,
      package_id: pkgVer ? pkgVer.package_id : (data.packageId || null),
      package_version_id: pkgVer ? pkgVer.id : null,
      package_version_number: pkgVer ? pkgVer.version_number : 1,
      package_name: pkgVer ? pkgVer.pkg_name : (data.packageName || 'Custom'),
      event_name: (data.eventName || 'Studio Event').trim(),
      event_type: (data.eventType || 'Wedding').trim(),
      event_date: data.eventDate,
      location: (data.location || 'Salem').trim(),
      current_revision: 1,
      subtotal_paise: totals.subtotalPaise,
      discount_paise: totals.discountPaise,
      tax_pct: totals.taxPct,
      tax_rule_version: totals.taxRuleVersion,
      tax_paise: totals.taxPaise,
      total_paise: totals.totalPaise,
      status: data.status || 'Draft',
      valid_until: data.validUntil || null,
      notes: (data.notes || '').trim()
    }, client);

    const snapItems = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const unitPaise = Math.max(0, Math.round(Number(it.unitPricePaise ?? toPaise(it.unitPrice)) || 0));
      const qty = Math.max(1, Math.floor(Number(it.qty) || 1));
      await client.query(
        'INSERT INTO quotation_items (quotation_id, label, qty, unit_price_paise, sort_order) VALUES ($1, $2, $3, $4, $5)',
        [q.id, String(it.label).trim(), qty, unitPaise, i]
      );
      snapItems.push({ label: String(it.label).trim(), qty, unit_price_paise: unitPaise });
    }

    await client.query(
      `INSERT INTO quotation_versions (quotation_id, revision_number, status, subtotal_paise, discount_paise, tax_pct, tax_rule_version, tax_paise, total_paise, items_snapshot, note, created_by)
       VALUES ($1, 1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11)`,
      [q.id, q.status, q.subtotal_paise, q.discount_paise, q.tax_pct, q.tax_rule_version, q.tax_paise, q.total_paise, JSON.stringify(snapItems), q.notes, actorAdminId]
    );

    if (q.enquiry_id) {
      await client.query(
        `UPDATE enquiries SET status = 'Quoted', updated_at = NOW() WHERE id = $1 AND status IN ('New', 'Contacted')`,
        [q.enquiry_id]
      );
    }

    await logAudit({ actorAdminId, actionType: 'create', entityType: 'quotation', entityId: q.id, message: `Created quotation ${q.quote_number}` }, client);
    return { ...q, items: snapItems };
  });
}

async function reviseQuotation(id, patch, actorAdminId) {
  return repo.withTransaction(async client => {
    const q = await repo.findById('quotations', id, client);
    if (!q) throw new NotFoundError('Quotation not found.');
    if (q.status === 'Converted') throw new ConflictError('Converted quotations cannot be revised.');

    const existingItems = (await client.query('SELECT label, qty, unit_price_paise FROM quotation_items WHERE quotation_id = $1 ORDER BY sort_order', [id])).rows;
    const nextItems = Array.isArray(patch.items) && patch.items.length
      ? patch.items.map(it => ({ label: String(it.label).trim(), qty: Math.max(1, Number(it.qty) || 1), unit_price_paise: Math.max(0, Math.round(Number(it.unitPricePaise ?? toPaise(it.unitPrice)) || 0)) }))
      : existingItems;

    const totals = calcTotalsPaise(
      nextItems.map(x => ({ qty: x.qty, unitPricePaise: x.unit_price_paise })),
      patch.discount !== undefined ? toPaise(patch.discount) : q.discount_paise,
      patch.taxPct !== undefined ? Number(patch.taxPct) : Number(q.tax_pct),
      env.taxRuleVersion
    );
    const nextRev = q.current_revision + 1;

    await client.query('DELETE FROM quotation_items WHERE quotation_id = $1', [id]);
    for (let i = 0; i < nextItems.length; i++) {
      await client.query(
        'INSERT INTO quotation_items (quotation_id, label, qty, unit_price_paise, sort_order) VALUES ($1, $2, $3, $4, $5)',
        [id, nextItems[i].label, nextItems[i].qty, nextItems[i].unit_price_paise, i]
      );
    }

    const updated = await repo.update('quotations', id, {
      current_revision: nextRev,
      subtotal_paise: totals.subtotalPaise,
      discount_paise: totals.discountPaise,
      tax_pct: totals.taxPct,
      tax_rule_version: totals.taxRuleVersion,
      tax_paise: totals.taxPaise,
      total_paise: totals.totalPaise,
      notes: patch.notes !== undefined ? patch.notes : q.notes
    }, client);

    await client.query(
      `INSERT INTO quotation_versions (quotation_id, revision_number, status, subtotal_paise, discount_paise, tax_pct, tax_rule_version, tax_paise, total_paise, items_snapshot, note, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12)`,
      [id, nextRev, updated.status, updated.subtotal_paise, updated.discount_paise, updated.tax_pct, updated.tax_rule_version, updated.tax_paise, updated.total_paise, JSON.stringify(nextItems), patch.revisionNote || 'Revised quotation', actorAdminId]
    );

    await logAudit({ actorAdminId, actionType: 'revise', entityType: 'quotation', entityId: id, message: `Revised ${updated.quote_number} to Rev ${nextRev}` }, client);
    return { ...updated, items: nextItems };
  });
}

async function setQuotationStatus(id, status, actorAdminId) {
  return repo.withTransaction(async client => {
    const q = await repo.findById('quotations', id, client);
    if (!q) throw new NotFoundError('Quotation not found.');
    const updated = await repo.update('quotations', id, { status }, client);
    await logAudit({ actorAdminId, actionType: 'status', entityType: 'quotation', entityId: id, message: `${q.quote_number} marked ${status}` }, client);
    return updated;
  });
}

/**
 * Atomic & idempotent quotation acceptance + booking/event creation.
 * Locked with FOR UPDATE so concurrent calls cannot double-convert.
 */
async function convertQuotationToBooking(quotationId, { advance = 0, method = 'Advance', reference = '' }, actorAdminId) {
  assertNonNegative(advance, 'Advance');
  return repo.withTransaction(async client => {
    const qRes = await client.query(
      'SELECT * FROM quotations WHERE id = $1 AND deleted_at IS NULL FOR UPDATE',
      [quotationId]
    );
    if (!qRes.rows.length) throw new NotFoundError('Quotation not found.');
    const q = qRes.rows[0];

    // Idempotent check: return existing booking if already converted
    if (q.status === 'Converted') {
      const existingBk = await client.query('SELECT * FROM bookings WHERE quotation_id = $1 AND deleted_at IS NULL', [quotationId]);
      if (existingBk.rows.length) {
        const existingEv = await client.query('SELECT * FROM events WHERE booking_id = $1 AND deleted_at IS NULL', [existingBk.rows[0].id]);
        return { idempotent: true, booking: existingBk.rows[0], event: existingEv.rows[0] || null };
      }
      throw new ConflictError('Quotation is already converted.');
    }

    let clientId = q.client_id;
    if (!clientId && q.enquiry_id) {
      const enqRes = await client.query('SELECT * FROM enquiries WHERE id = $1', [q.enquiry_id]);
      if (enqRes.rows.length) {
        const enq = enqRes.rows[0];
        if (enq.client_id) clientId = enq.client_id;
        else {
          const newClient = await repo.create('clients', {
            name: enq.name, phone: enq.phone, email: enq.email, event_type: enq.event_type, booking_date: enq.event_date, notes: enq.notes
          }, client);
          clientId = newClient.id;
          await client.query('UPDATE enquiries SET client_id = $1, updated_at = NOW() WHERE id = $2', [clientId, enq.id]);
        }
      }
    }
    if (!clientId) throw new ValidationError('Quotation must be linked to a client or enquiry before booking.');

    const advPaise = toPaise(advance);
    if (advPaise > Number(q.total_paise)) {
      throw new ValidationError('Initial advance cannot exceed quotation total.');
    }

    const bookingCode = await nextSeqCode('BK', 'bookings', 'booking_code', client);
    const booking = await repo.create('bookings', {
      booking_code: bookingCode,
      client_id: clientId,
      enquiry_id: q.enquiry_id,
      quotation_id: q.id,
      package_id: q.package_id,
      package_version_id: q.package_version_id,
      package_version_number: q.package_version_number,
      package_name: q.package_name || 'Standard',
      status: 'Confirmed',
      total_paise: q.total_paise,
      notes: q.notes
    }, client);

    const eventDate = q.event_date instanceof Date ? q.event_date.toISOString().slice(0, 10) : String(q.event_date).slice(0, 10);
    const event = await repo.create('events', {
      booking_id: booking.id,
      client_id: clientId,
      quotation_id: q.id,
      package_id: q.package_id,
      package_version_number: q.package_version_number,
      name: q.event_name || `${q.package_name} Event`,
      location: q.location || 'Salem',
      package_name: q.package_name || 'Standard',
      event_date: eventDate,
      dates: JSON.stringify([{ date: eventDate, type: q.event_type || 'Wedding' }]),
      total_paise: q.total_paise,
      status: 'Scheduled',
      notes: q.notes
    }, client);

    if (advPaise > 0) {
      await repo.create('payments', {
        event_id: event.id,
        booking_id: booking.id,
        client_id: clientId,
        amount_paise: advPaise,
        currency: env.currency,
        method,
        payment_date: new Date().toISOString().slice(0, 10),
        transaction_ref: reference || null,
        note: `Advance on ${booking.booking_code}`,
        recorded_by: actorAdminId
      }, client);
    }

    await repo.update('quotations', q.id, { client_id: clientId, status: 'Converted' }, client);
    if (q.enquiry_id) {
      await client.query("UPDATE enquiries SET status = 'Converted', client_id = $1, updated_at = NOW() WHERE id = $2", [clientId, q.enquiry_id]);
    }

    await logAudit({ actorAdminId, actionType: 'convert', entityType: 'booking', entityId: booking.id, message: `Converted ${q.quote_number} to booking ${booking.booking_code}` }, client);
    return { idempotent: false, booking, event };
  });
}

// ---------- Bookings & Events ----------
async function listBookings(opts) { return repo.findMany('bookings', opts); }
async function listEvents(opts) { return repo.findMany('events', opts); }

async function createEvent(data, actorAdminId) {
  assertRequired(data.clientId, 'Client');
  assertRequired(data.name, 'Event name');
  assertDate(data.eventDate, 'Event date');
  assertNonNegative(data.total || 0, 'Total');

  return repo.withTransaction(async client => {
    const c = await repo.findById('clients', data.clientId, client);
    if (!c) throw new NotFoundError('Client not found.');

    const totalPaise = toPaise(data.total || 0);
    const bookingCode = await nextSeqCode('BK', 'bookings', 'booking_code', client);
    const booking = await repo.create('bookings', {
      external_ref: data.bookingExternalRef || null,
      booking_code: bookingCode,
      client_id: c.id,
      package_id: data.packageId || null,
      package_version_number: Number(data.packageVersion || 1),
      package_name: data.packageName || 'Standard',
      status: 'Confirmed',
      total_paise: totalPaise
    }, client);

    const event = await repo.create('events', {
      external_ref: data.externalRef || null,
      booking_id: booking.id,
      client_id: c.id,
      package_id: data.packageId || null,
      package_version_number: Number(data.packageVersion || 1),
      name: data.name.trim(),
      location: (data.location || 'Salem').trim(),
      package_name: data.packageName || 'Standard',
      event_date: data.eventDate,
      dates: JSON.stringify(Array.isArray(data.dates) && data.dates.length ? data.dates : [{ date: data.eventDate, type: data.eventType || 'Wedding' }]),
      total_paise: totalPaise,
      status: 'Scheduled',
      notes: (data.notes || '').trim()
    }, client);

    await logAudit({ actorAdminId, actionType: 'create', entityType: 'event', entityId: event.id, message: `Created event ${event.name}` }, client);
    return { booking, event };
  });
}

async function updateEvent(id, patch, actorAdminId) {
  return repo.withTransaction(async client => {
    const row = await repo.update('events', id, {
      name: patch.name,
      location: patch.location,
      status: patch.status,
      total_paise: patch.total !== undefined ? toPaise(patch.total) : undefined,
      notes: patch.notes,
      completed_at: patch.status === 'Completed' ? new Date() : undefined
    }, client);
    if (!row) throw new NotFoundError('Event not found.');
    await logAudit({ actorAdminId, actionType: 'update', entityType: 'event', entityId: id, message: `Updated event ${row.name}` }, client);
    return row;
  });
}

module.exports = {
  listClients, getClient, createClient, updateClient, deleteClient,
  listEnquiries, createEnquiry, updateEnquiry,
  listPackages, createPackage, createPackageVersion,
  listQuotations, createQuotation, reviseQuotation, setQuotationStatus, convertQuotationToBooking,
  listBookings, listEvents, createEvent, updateEvent
};
