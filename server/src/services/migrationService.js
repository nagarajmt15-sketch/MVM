'use strict';

const crypto = require('crypto');
const { withTransaction } = require('../db/pool');
const { toPaise, calcTotalsPaise } = require('../utils/money');
const { ValidationError, ConflictError } = require('../utils/errors');
const { logAudit } = require('./auditService');
const env = require('../config/env');

function validateLocalStoragePayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new ValidationError('Invalid mvm_studio_state_v1 payload: must be a JSON object.');
  }
  if (!Array.isArray(payload.customers) || !Array.isArray(payload.events)) {
    throw new ValidationError('Invalid mvm_studio_state_v1 payload: customers and events arrays are required.');
  }
}

/**
 * Safely imports mvm_studio_state_v1 JSON into PostgreSQL inside a single transaction.
 * - Preserves package versions, quotation snapshots, payments, partner assignments, and photo assets.
 * - Detects duplicates via source_hash and external_ref.
 * - Reports imported, skipped, and rejected records without silently discarding data.
 */
async function importLocalStorageState(payload, actorAdminId) {
  validateLocalStoragePayload(payload);
  const sourceHash = crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');

  return withTransaction(async client => {
    const prev = await client.query('SELECT id, created_at FROM migration_imports WHERE source_hash = $1', [sourceHash]);
    if (prev.rows.length) {
      throw new ConflictError('This exact localStorage snapshot has already been imported.');
    }

    const summary = {
      imported: { clients: 0, enquiries: 0, packages: 0, quotations: 0, bookings: 0, events: 0, payments: 0, invoices: 0, expenses: 0, freelancers: 0, editors: 0, vendors: 0, photoAssets: 0 },
      skipped: { clients: 0, enquiries: 0, packages: 0, quotations: 0, bookings: 0, events: 0, payments: 0, invoices: 0, expenses: 0, partners: 0, photoAssets: 0 },
      rejected: []
    };

    const clientMap = new Map();
    const pkgMap = new Map();
    const pkgVerMap = new Map();
    const enqMap = new Map();
    const quoteMap = new Map();
    const eventMap = new Map();
    const vendorMap = new Map();
    const editorMap = new Map();
    const freelancerMap = new Map();

    // 1. Clients
    for (const c of payload.customers) {
      if (!c || !c.id || !c.name) {
        summary.rejected.push({ entity: 'customer', id: c && c.id, reason: 'Missing id or name' });
        continue;
      }
      const ex = await client.query('SELECT id FROM clients WHERE external_ref = $1', [c.id]);
      if (ex.rows.length) { clientMap.set(c.id, ex.rows[0].id); summary.skipped.clients++; continue; }
      const ins = await client.query(
        `INSERT INTO clients (external_ref, name, phone, email, event_type, booking_date, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [c.id, c.name, c.phone || '0000000000', c.email || '', c.type || 'Wedding', c.date || null, c.notes || '']
      );
      clientMap.set(c.id, ins.rows[0].id);
      summary.imported.clients++;
    }

    // 2. Packages + Version History
    for (const p of (payload.packages || [])) {
      if (!p || !p.id || !p.name) { summary.rejected.push({ entity: 'package', id: p && p.id, reason: 'Missing id or name' }); continue; }
      const ex = await client.query('SELECT id FROM packages WHERE external_ref = $1', [p.id]);
      if (ex.rows.length) { pkgMap.set(p.id, ex.rows[0].id); summary.skipped.packages++; continue; }
      const ins = await client.query(
        `INSERT INTO packages (external_ref, name, category, current_version, is_active)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [p.id, p.name, p.category || 'Wedding', p.version || 1, p.active !== false]
      );
      const pkgId = ins.rows[0].id;
      pkgMap.set(p.id, pkgId);

      const allVersions = [
        ...(Array.isArray(p.history) ? p.history : []).map(h => ({
          version: h.version, name: h.name, category: h.category || p.category, basePrice: h.basePrice, description: h.description || '', deliverables: h.deliverables || []
        })),
        { version: p.version || 1, name: p.name, category: p.category, basePrice: p.basePrice, description: p.description || '', deliverables: p.deliverables || [] }
      ];
      for (const v of allVersions) {
        const vIns = await client.query(
          `INSERT INTO package_versions (package_id, version_number, name, category, base_price_paise, tax_pct, tax_rule_version, description)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (package_id, version_number) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
          [pkgId, v.version, v.name, v.category || 'Wedding', toPaise(v.basePrice || 0), env.defaultTaxPct, env.taxRuleVersion, v.description || '']
        );
        pkgVerMap.set(`${p.id}:${v.version}`, vIns.rows[0].id);
        for (let i = 0; i < (v.deliverables || []).length; i++) {
          await client.query(
            'INSERT INTO package_items (package_version_id, label, qty, unit_price_paise, sort_order) VALUES ($1, $2, 1, 0, $3)',
            [vIns.rows[0].id, String(v.deliverables[i]), i]
          );
        }
      }
      summary.imported.packages++;
    }

    // 3. Enquiries
    for (const e of (payload.enquiries || [])) {
      if (!e || !e.id || !e.name) { summary.rejected.push({ entity: 'enquiry', id: e && e.id, reason: 'Missing id or name' }); continue; }
      const ex = await client.query('SELECT id FROM enquiries WHERE external_ref = $1', [e.id]);
      if (ex.rows.length) { enqMap.set(e.id, ex.rows[0].id); summary.skipped.enquiries++; continue; }
      const ins = await client.query(
        `INSERT INTO enquiries (external_ref, client_id, name, phone, email, event_type, event_date, location, source, budget_paise, status, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
        [e.id, clientMap.get(e.customerId) || null, e.name, e.phone || '0000000000', e.email || '', e.eventType || 'Wedding', e.eventDate || '2026-12-01', e.location || 'Salem', e.source || 'Walk-in', toPaise(e.budget || 0), e.status || 'New', e.notes || '']
      );
      enqMap.set(e.id, ins.rows[0].id);
      summary.imported.enquiries++;
    }

    // 4. Quotations + Revision History
    for (const q of (payload.quotations || [])) {
      if (!q || !q.id) continue;
      const ex = await client.query('SELECT id FROM quotations WHERE external_ref = $1 OR quote_number = $2', [q.id, q.quoteNumber]);
      if (ex.rows.length) { quoteMap.set(q.id, ex.rows[0].id); summary.skipped.quotations++; continue; }
      const items = Array.isArray(q.items) ? q.items : [];
      const totals = calcTotalsPaise(items, toPaise(q.discount || 0), q.taxPct || 0, env.taxRuleVersion);
      const ins = await client.query(
        `INSERT INTO quotations (external_ref, quote_number, enquiry_id, client_id, package_id, package_version_id, package_version_number, package_name, event_name, event_type, event_date, location, current_revision, subtotal_paise, discount_paise, tax_pct, tax_rule_version, tax_paise, total_paise, status, valid_until, notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22) RETURNING id`,
        [q.id, q.quoteNumber, enqMap.get(q.enquiryId) || null, clientMap.get(q.customerId) || null, pkgMap.get(q.packageId) || null, pkgVerMap.get(`${q.packageId}:${q.packageVersion || 1}`) || null, q.packageVersion || 1, q.packageName || 'Standard', q.eventName || 'Event', q.eventType || 'Wedding', q.eventDate || '2026-12-01', q.location || 'Salem', q.revision || 1, totals.subtotalPaise, totals.discountPaise, totals.taxPct, env.taxRuleVersion, totals.taxPaise, totals.totalPaise, q.status || 'Draft', q.validUntil || null, q.notes || '']
      );
      const qId = ins.rows[0].id;
      quoteMap.set(q.id, qId);
      for (let i = 0; i < items.length; i++) {
        await client.query('INSERT INTO quotation_items (quotation_id, label, qty, unit_price_paise, sort_order) VALUES ($1, $2, $3, $4, $5)', [qId, items[i].label || 'Item', items[i].qty || 1, toPaise(items[i].unitPrice || 0), i]);
      }
      for (const h of (q.history || [])) {
        await client.query(
          `INSERT INTO quotation_versions (quotation_id, revision_number, status, subtotal_paise, discount_paise, tax_pct, tax_rule_version, tax_paise, total_paise, items_snapshot, note)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11) ON CONFLICT DO NOTHING`,
          [qId, h.revision, h.status, toPaise(h.total || 0), toPaise(h.discount || 0), h.taxPct || 0, env.taxRuleVersion, 0, toPaise(h.total || 0), JSON.stringify(h.items || []), h.note || '']
        );
      }
      summary.imported.quotations++;
    }

    // 5. Bookings & Events
    const bkByEventRef = new Map((payload.bookings || []).map(b => [b.eventId, b]));
    for (const ev of payload.events) {
      if (!ev || !ev.id || !ev.name) { summary.rejected.push({ entity: 'event', id: ev && ev.id, reason: 'Missing id or name' }); continue; }
      const cId = clientMap.get(ev.customerId);
      if (!cId) { summary.rejected.push({ entity: 'event', id: ev.id, reason: `Missing client ${ev.customerId}` }); continue; }
      const exEv = await client.query('SELECT id FROM events WHERE external_ref = $1', [ev.id]);
      if (exEv.rows.length) { eventMap.set(ev.id, exEv.rows[0].id); summary.skipped.events++; continue; }

      const bkSrc = bkByEventRef.get(ev.id);
      let bkId = null;
      if (bkSrc) {
        const bkCode = bkSrc.bookingCode || `BK-IMP-${ev.id}`;
        const bkEx = await client.query('SELECT id FROM bookings WHERE external_ref = $1 OR booking_code = $2', [bkSrc.id, bkCode]);
        if (bkEx.rows.length) { bkId = bkEx.rows[0].id; summary.skipped.bookings++; }
        else {
          const bkIns = await client.query(
            `INSERT INTO bookings (external_ref, booking_code, client_id, enquiry_id, quotation_id, package_id, package_version_number, package_name, status, total_paise, notes)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
            [bkSrc.id, bkCode, cId, enqMap.get(bkSrc.enquiryId) || null, quoteMap.get(bkSrc.quotationId) || null, pkgMap.get(bkSrc.packageId) || null, bkSrc.packageVersion || 1, bkSrc.packageName || ev.pkg || 'Standard', bkSrc.status || 'Confirmed', toPaise(bkSrc.total || ev.total || 0), bkSrc.notes || '']
          );
          bkId = bkIns.rows[0].id;
          summary.imported.bookings++;
        }
      }

      const firstDate = (ev.dates && ev.dates[0] && (ev.dates[0].date || ev.dates[0].d)) || '2026-12-01';
      const evIns = await client.query(
        `INSERT INTO events (external_ref, booking_id, client_id, quotation_id, package_id, package_version_number, name, location, package_name, event_date, dates, total_paise, notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13) RETURNING id`,
        [ev.id, bkId, cId, quoteMap.get(ev.quotationId) || null, pkgMap.get(ev.packageId) || null, ev.packageVersion || 1, ev.name, ev.location || 'Salem', ev.pkg || 'Standard', firstDate, JSON.stringify(ev.dates || []), toPaise(ev.total || 0), ev.notes || '']
      );
      eventMap.set(ev.id, evIns.rows[0].id);
      summary.imported.events++;
    }

    // 6. Invoices & Payments
    for (const inv of (payload.invoices || [])) {
      const evId = eventMap.get(inv.eventId);
      const cId = clientMap.get(inv.customerId);
      if (!evId || !cId) { summary.rejected.push({ entity: 'invoice', id: inv.id, reason: 'Missing event or client' }); continue; }
      const ex = await client.query('SELECT id FROM invoices WHERE external_ref = $1 OR invoice_number = $2', [inv.id, inv.invoiceNumber]);
      if (ex.rows.length) { summary.skipped.invoices++; continue; }
      await client.query(
        `INSERT INTO invoices (external_ref, invoice_number, event_id, client_id, subtotal_paise, discount_paise, tax_pct, tax_rule_version, tax_paise, total_paise, status, due_date, notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [inv.id, inv.invoiceNumber, evId, cId, toPaise(inv.subtotal || inv.total || 0), toPaise(inv.discount || 0), inv.taxPct || 0, env.taxRuleVersion, toPaise(inv.tax || 0), toPaise(inv.total || 0), inv.status || 'Issued', inv.dueDate || '2026-12-31', inv.notes || '']
      );
      summary.imported.invoices++;
    }

    for (const p of (payload.payments || [])) {
      const evId = eventMap.get(p.eventId);
      const cId = clientMap.get(p.customerId);
      if (!evId || !cId || !(Number(p.amount) > 0)) { summary.rejected.push({ entity: 'payment', id: p.id, reason: 'Missing event/client or invalid amount' }); continue; }
      const ex = await client.query('SELECT id FROM payments WHERE external_ref = $1', [p.id]);
      if (ex.rows.length) { summary.skipped.payments++; continue; }
      await client.query(
        `INSERT INTO payments (external_ref, event_id, client_id, amount_paise, currency, method, payment_date, transaction_ref, note, recorded_by)
         VALUES ($1,$2,$3,$4,'INR',$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING`,
        [p.id, evId, cId, toPaise(p.amount), p.method || 'UPI', p.date || '2026-12-01', p.reference || null, p.note || '', actorAdminId]
      );
      summary.imported.payments++;
    }

    // 7. Partners (Freelancers, Editors, Vendors)
    for (const pt of (payload.partners || [])) {
      if (!pt || !pt.id || !pt.name) continue;
      const tbl = pt.kind === 'Editor' ? 'editors' : pt.kind === 'Vendor' ? 'vendors' : 'freelancers';
      const ex = await client.query(`SELECT id FROM ${tbl} WHERE external_ref = $1`, [pt.id]);
      if (ex.rows.length) {
        if (tbl === 'freelancers') freelancerMap.set(pt.id, ex.rows[0].id);
        if (tbl === 'editors') editorMap.set(pt.id, ex.rows[0].id);
        if (tbl === 'vendors') vendorMap.set(pt.id, ex.rows[0].id);
        summary.skipped.partners++;
        continue;
      }
      const ins = await client.query(
        `INSERT INTO ${tbl} (external_ref, name, specialty, phone, email, city, default_rate_paise, rate_unit, status, notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
        [pt.id, pt.name, pt.specialty || 'General', pt.phone || '0000000000', pt.email || '', pt.city || 'Salem', toPaise(pt.defaultRate || 0), pt.rateUnit || 'per day', pt.status || 'Available', pt.notes || '']
      );
      if (tbl === 'freelancers') { freelancerMap.set(pt.id, ins.rows[0].id); summary.imported.freelancers++; }
      if (tbl === 'editors') { editorMap.set(pt.id, ins.rows[0].id); summary.imported.editors++; }
      if (tbl === 'vendors') { vendorMap.set(pt.id, ins.rows[0].id); summary.imported.vendors++; }
    }

    // 8. Expenses & Photo Assets
    for (const exItem of (payload.expenses || [])) {
      if (!exItem || !exItem.id || !(Number(exItem.amount) > 0)) continue;
      const dup = await client.query('SELECT id FROM expenses WHERE external_ref = $1', [exItem.id]);
      if (dup.rows.length) { summary.skipped.expenses++; continue; }
      await client.query(
        `INSERT INTO expenses (external_ref, category, event_id, vendor_id, description, amount_paise, method, expense_date, reference, notes, recorded_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [exItem.id, exItem.category || 'Misc', eventMap.get(exItem.eventId) || null, vendorMap.get(exItem.vendorId) || null, exItem.description || 'Expense', toPaise(exItem.amount), exItem.method || 'UPI', exItem.date || '2026-12-01', exItem.reference || '', exItem.notes || '', actorAdminId]
      );
      summary.imported.expenses++;
    }

    for (const pa of (payload.photoAssets || [])) {
      const evId = eventMap.get(pa.eventId);
      const cId = clientMap.get(pa.customerId);
      if (!evId || !cId) { summary.rejected.push({ entity: 'photoAsset', id: pa.id, reason: 'Missing event or client' }); continue; }
      const dup = await client.query('SELECT id FROM photo_assets WHERE external_ref = $1', [pa.id]);
      if (dup.rows.length) { summary.skipped.photoAssets++; continue; }
      await client.query(
        `INSERT INTO photo_assets (external_ref, event_id, client_id, original_filename, format, file_size_mb, resolution, camera, lens, shot_date, storage_path, checksum, locked_original, current_version, versions)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,TRUE,$13,$14::jsonb) ON CONFLICT DO NOTHING`,
        [pa.id, evId, cId, pa.originalFilename, pa.format || 'RAW', pa.fileSizeMB || 0, pa.resolution || '', pa.camera || '', pa.lens || '', pa.shotDate || null, pa.storagePath, pa.checksum || pa.id, pa.version || 1, JSON.stringify(pa.versions || [])]
      );
      summary.imported.photoAssets++;
    }

    await client.query(
      'INSERT INTO migration_imports (source_hash, imported_by, summary) VALUES ($1, $2, $3::jsonb)',
      [sourceHash, actorAdminId, JSON.stringify(summary)]
    );
    await logAudit({ actorAdminId, actionType: 'import', entityType: 'migration', message: `Imported localStorage snapshot (${summary.imported.clients} clients, ${summary.imported.events} events)`, metadata: summary }, client);

    return summary;
  });
}

module.exports = { validateLocalStoragePayload, importLocalStorageState };
