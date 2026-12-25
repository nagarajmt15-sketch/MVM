'use strict';

const { PostgresDataRepository } = require('../repositories/PostgresDataRepository');
const { toPaise, calcTotalsPaise } = require('../utils/money');
const { ValidationError, NotFoundError, ConflictError } = require('../utils/errors');
const { assertRequired, assertDate, assertPositive, assertNonNegative } = require('../utils/validate');
const { logAudit } = require('./auditService');
const env = require('../config/env');

const repo = new PostgresDataRepository();

async function nextInvoiceNumber(client) {
  const yr = new Date().getFullYear();
  const res = await client.query("SELECT COUNT(*)::int AS cnt FROM invoices WHERE invoice_number LIKE $1", [`INV-${yr}-%`]);
  return `INV-${yr}-${String(res.rows[0].cnt + 1).padStart(3, '0')}`;
}

// ---------- Coupons ----------
async function listCoupons(opts) { return repo.findMany('coupons', opts); }

async function createCoupon(data, actorAdminId) {
  assertRequired(data.code, 'Coupon code');
  assertPositive(data.discountValue, 'Discount value');
  if (!['PERCENT', 'FIXED_PAISE'].includes(data.discountType)) {
    throw new ValidationError('discountType must be PERCENT or FIXED_PAISE');
  }
  const value = data.discountType === 'PERCENT'
    ? Math.min(100, Math.round(Number(data.discountValue)))
    : toPaise(data.discountValue);

  return repo.withTransaction(async client => {
    const row = await repo.create('coupons', {
      code: data.code.trim().toUpperCase(),
      discount_type: data.discountType,
      discount_value: value,
      max_discount_paise: data.maxDiscount !== undefined ? toPaise(data.maxDiscount) : null,
      min_order_paise: toPaise(data.minOrder || 0),
      usage_limit: data.usageLimit ? Math.floor(Number(data.usageLimit)) : null,
      valid_from: data.validFrom || null,
      valid_until: data.validUntil || null,
      is_active: data.isActive === undefined ? true : !!data.isActive
    }, client);
    await logAudit({ actorAdminId, actionType: 'create', entityType: 'coupon', entityId: row.id, message: `Created coupon ${row.code}` }, client);
    return row;
  });
}

async function validateCouponForSubtotal(code, subtotalPaise, client = null) {
  const exec = client ? (s, p) => client.query(s, p) : (s, p) => repo.exec(s, p);
  const res = await exec('SELECT * FROM coupons WHERE UPPER(code) = $1 AND deleted_at IS NULL', [String(code).trim().toUpperCase()]);
  if (!res.rows.length) throw new NotFoundError('Coupon code not found.');
  const c = res.rows[0];
  const today = new Date().toISOString().slice(0, 10);
  if (!c.is_active) throw new ConflictError('Coupon is inactive.');
  if (c.valid_from && today < String(c.valid_from).slice(0, 10)) throw new ConflictError('Coupon is not yet active.');
  if (c.valid_until && today > String(c.valid_until).slice(0, 10)) throw new ConflictError('Coupon has expired.');
  if (c.usage_limit !== null && c.used_count >= c.usage_limit) throw new ConflictError('Coupon usage limit reached.');
  if (subtotalPaise < Number(c.min_order_paise)) throw new ConflictError('Order subtotal does not meet coupon minimum.');

  let discountPaise = c.discount_type === 'PERCENT'
    ? Math.round((subtotalPaise * Number(c.discount_value)) / 100)
    : Number(c.discount_value);
  if (c.max_discount_paise !== null) {
    discountPaise = Math.min(discountPaise, Number(c.max_discount_paise));
  }
  discountPaise = Math.min(subtotalPaise, Math.max(0, discountPaise));
  return { coupon: c, discountPaise };
}

// ---------- Invoices ----------
async function listInvoices(opts) {
  const res = await repo.findMany('invoices', opts);
  for (const inv of res.rows) {
    const itemsRes = await repo.exec('SELECT * FROM invoice_items WHERE invoice_id = $1 ORDER BY sort_order', [inv.id]);
    inv.items = itemsRes.rows;
    inv.balance_paise = Math.max(0, Number(inv.total_paise) - Number(inv.paid_paise));
  }
  return res;
}

async function createInvoice(data, actorAdminId) {
  assertRequired(data.eventId, 'Event');
  const dueDate = data.dueDate || new Date().toISOString().slice(0, 10);
  assertDate(dueDate, 'Due date');

  return repo.withTransaction(async client => {
    const ev = await repo.findById('events', data.eventId, client);
    if (!ev) throw new NotFoundError('Event not found.');

    let items = Array.isArray(data.items) && data.items.length ? data.items : null;
    let baseDiscountPaise = toPaise(data.discount || 0);
    let taxPct = data.taxPct !== undefined ? Number(data.taxPct) : env.defaultTaxPct;

    if (!items && ev.quotation_id) {
      const qRes = await client.query('SELECT * FROM quotations WHERE id = $1', [ev.quotation_id]);
      const qiRes = await client.query('SELECT label, qty, unit_price_paise FROM quotation_items WHERE quotation_id = $1 ORDER BY sort_order', [ev.quotation_id]);
      if (qiRes.rows.length) {
        items = qiRes.rows.map(r => ({ label: r.label, qty: r.qty, unitPricePaise: r.unit_price_paise }));
        if (qRes.rows.length) {
          if (data.discount === undefined) baseDiscountPaise = Number(qRes.rows[0].discount_paise);
          if (data.taxPct === undefined) taxPct = Number(qRes.rows[0].tax_pct);
        }
      }
    }
    if (!items) {
      items = [{ label: `${ev.package_name} – ${ev.name}`, qty: 1, unitPricePaise: Number(ev.total_paise) }];
    }

    const subtotalPre = calcTotalsPaise(items, 0, 0, env.taxRuleVersion).subtotalPaise;
    let coupon = null;
    let couponDiscount = 0;
    if (data.couponCode) {
      const cRes = await validateCouponForSubtotal(data.couponCode, subtotalPre, client);
      coupon = cRes.coupon;
      couponDiscount = cRes.discountPaise;
    }

    const totals = calcTotalsPaise(items, baseDiscountPaise + couponDiscount, taxPct, env.taxRuleVersion);
    const paidRes = await client.query('SELECT COALESCE(SUM(amount_paise), 0)::bigint AS paid FROM payments WHERE event_id = $1', [ev.id]);
    const paidPaise = Number(paidRes.rows[0].paid);
    const status = totals.totalPaise > 0 && paidPaise >= totals.totalPaise ? 'Paid' : paidPaise > 0 ? 'Partially Paid' : 'Issued';

    const invoiceNumber = data.invoiceNumber || await nextInvoiceNumber(client);
    const inv = await repo.create('invoices', {
      external_ref: data.externalRef || null,
      invoice_number: invoiceNumber,
      event_id: ev.id,
      booking_id: ev.booking_id,
      client_id: ev.client_id,
      coupon_id: coupon ? coupon.id : null,
      subtotal_paise: totals.subtotalPaise,
      discount_paise: totals.discountPaise,
      tax_pct: totals.taxPct,
      tax_rule_version: totals.taxRuleVersion,
      tax_paise: totals.taxPaise,
      total_paise: totals.totalPaise,
      paid_paise: paidPaise,
      currency: env.currency,
      status,
      due_date: dueDate,
      notes: (data.notes || '').trim()
    }, client);

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      await client.query(
        'INSERT INTO invoice_items (invoice_id, label, qty, unit_price_paise, sort_order) VALUES ($1, $2, $3, $4, $5)',
        [inv.id, String(it.label).trim(), Math.max(1, Number(it.qty) || 1), Math.max(0, Math.round(Number(it.unitPricePaise ?? toPaise(it.unitPrice)) || 0)), i]
      );
    }

    if (coupon) {
      await client.query('UPDATE coupons SET used_count = used_count + 1, updated_at = NOW() WHERE id = $1', [coupon.id]);
      await client.query(
        'INSERT INTO coupon_redemptions (coupon_id, client_id, invoice_id, discount_applied_paise) VALUES ($1, $2, $3, $4)',
        [coupon.id, ev.client_id, inv.id, couponDiscount]
      );
    }

    await logAudit({ actorAdminId, actionType: 'create', entityType: 'invoice', entityId: inv.id, message: `Issued invoice ${inv.invoice_number}` }, client);
    return { ...inv, balance_paise: Math.max(0, Number(inv.total_paise) - paidPaise) };
  });
}

// ---------- Payments (Duplicate-Protected & Transactional) ----------
async function listPayments(opts) { return repo.findMany('payments', opts); }

async function recordPayment(data, actorAdminId) {
  assertRequired(data.eventId, 'Event');
  assertPositive(data.amount, 'Payment amount');
  const payDate = data.paymentDate || new Date().toISOString().slice(0, 10);
  assertDate(payDate, 'Payment date');
  const method = String(data.method || 'UPI').trim();
  const txRef = String(data.transactionRef || '').trim();
  const amountPaise = toPaise(data.amount);

  return repo.withTransaction(async client => {
    const evRes = await client.query('SELECT * FROM events WHERE id = $1 AND deleted_at IS NULL FOR UPDATE', [data.eventId]);
    if (!evRes.rows.length) throw new NotFoundError('Event not found.');
    const ev = evRes.rows[0];

    let inv = null;
    if (data.invoiceId) {
      const iRes = await client.query('SELECT * FROM invoices WHERE id = $1 AND deleted_at IS NULL FOR UPDATE', [data.invoiceId]);
      if (!iRes.rows.length) throw new NotFoundError('Invoice not found.');
      inv = iRes.rows[0];
    } else {
      const iRes = await client.query('SELECT * FROM invoices WHERE event_id = $1 AND deleted_at IS NULL ORDER BY issued_at DESC LIMIT 1 FOR UPDATE', [ev.id]);
      inv = iRes.rows[0] || null;
    }

    const paidRes = await client.query('SELECT COALESCE(SUM(amount_paise), 0)::bigint AS paid FROM payments WHERE event_id = $1', [ev.id]);
    const alreadyPaid = Number(paidRes.rows[0].paid);
    const targetTotal = inv ? Number(inv.total_paise) : Number(ev.total_paise);
    const balance = Math.max(0, targetTotal - alreadyPaid);

    if (balance <= 0) throw new ConflictError('Event/Invoice balance is already settled.');
    if (amountPaise > balance) {
      throw new ValidationError(`Payment amount exceeds remaining balance of INR ${(balance / 100).toFixed(2)}.`);
    }

    // Duplicate protection: matching transaction_ref OR identical event+amount+method+date
    if (txRef) {
      const dupRef = await client.query('SELECT id FROM payments WHERE LOWER(transaction_ref) = LOWER($1)', [txRef]);
      if (dupRef.rows.length) throw new ConflictError(`Duplicate transaction reference: ${txRef}`);
    }
    if (!data.allowDuplicate) {
      const dupSame = await client.query(
        'SELECT id FROM payments WHERE event_id = $1 AND amount_paise = $2 AND method = $3 AND payment_date = $4',
        [ev.id, amountPaise, method, payDate]
      );
      if (dupSame.rows.length) {
        throw new ConflictError('Duplicate payment detected for the same event, amount, method, and date.');
      }
    }

    const payment = await repo.create('payments', {
      external_ref: data.externalRef || null,
      event_id: ev.id,
      booking_id: ev.booking_id,
      invoice_id: inv ? inv.id : null,
      client_id: ev.client_id,
      amount_paise: amountPaise,
      currency: env.currency,
      method,
      payment_date: payDate,
      transaction_ref: txRef || null,
      note: (data.note || '').trim(),
      recorded_by: actorAdminId
    }, client);

    const newPaid = alreadyPaid + amountPaise;
    if (inv) {
      const nextStatus = newPaid >= Number(inv.total_paise) ? 'Paid' : 'Partially Paid';
      await repo.update('invoices', inv.id, { paid_paise: newPaid, status: nextStatus }, client);
    }

    await logAudit({ actorAdminId, actionType: 'payment', entityType: 'payment', entityId: payment.id, message: `Recorded payment of INR ${(amountPaise / 100).toFixed(2)} for ${ev.name}` }, client);
    return { payment, paidPaise: newPaid, balancePaise: Math.max(0, targetTotal - newPaid) };
  });
}

// ---------- Expenses ----------
async function listExpenses(opts) { return repo.findMany('expenses', opts); }

async function createExpense(data, actorAdminId) {
  assertRequired(data.category, 'Category');
  assertRequired(data.description, 'Description');
  assertPositive(data.amount, 'Amount');
  const expDate = data.expenseDate || new Date().toISOString().slice(0, 10);
  assertDate(expDate, 'Expense date');

  return repo.withTransaction(async client => {
    const row = await repo.create('expenses', {
      external_ref: data.externalRef || null,
      category: data.category.trim(),
      event_id: data.eventId || null,
      vendor_id: data.vendorId || null,
      description: data.description.trim(),
      amount_paise: toPaise(data.amount),
      currency: env.currency,
      method: (data.method || 'UPI').trim(),
      expense_date: expDate,
      reference: (data.reference || '').trim(),
      notes: (data.notes || '').trim(),
      recorded_by: actorAdminId
    }, client);
    await logAudit({ actorAdminId, actionType: 'create', entityType: 'expense', entityId: row.id, message: `Recorded expense ${row.description}` }, client);
    return row;
  });
}

async function deleteExpense(id, actorAdminId) {
  return repo.withTransaction(async client => {
    const ok = await repo.softDelete('expenses', id, client);
    if (!ok) throw new NotFoundError('Expense not found.');
    await logAudit({ actorAdminId, actionType: 'delete', entityType: 'expense', entityId: id, message: 'Soft-deleted expense' }, client);
    return true;
  });
}

module.exports = {
  listCoupons, createCoupon, validateCouponForSubtotal,
  listInvoices, createInvoice,
  listPayments, recordPayment,
  listExpenses, createExpense, deleteExpense
};
