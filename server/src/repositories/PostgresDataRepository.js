'use strict';

const { IDataRepository } = require('./IDataRepository');
const { query, withTransaction } = require('../db/pool');

// Explicit table & column whitelist prevents SQL identifier injection
const TABLE_ALLOWLIST = {
  clients: {
    softDelete: true,
    orderBy: 'created_at DESC',
    searchCols: ['name', 'phone', 'email', 'event_type'],
    filterCols: ['event_type'],
    writable: ['external_ref', 'name', 'phone', 'email', 'event_type', 'booking_date', 'notes']
  },
  enquiries: {
    softDelete: true,
    orderBy: 'created_at DESC',
    searchCols: ['name', 'phone', 'email', 'event_type', 'location', 'source'],
    filterCols: ['status', 'event_type', 'client_id'],
    writable: ['external_ref', 'client_id', 'name', 'phone', 'email', 'event_type', 'event_date', 'location', 'source', 'budget_paise', 'status', 'notes']
  },
  packages: {
    softDelete: true,
    orderBy: 'created_at ASC',
    searchCols: ['name', 'category'],
    filterCols: ['is_active', 'category'],
    writable: ['external_ref', 'name', 'category', 'current_version', 'is_active']
  },
  quotations: {
    softDelete: true,
    orderBy: 'created_at DESC',
    searchCols: ['quote_number', 'event_name', 'package_name', 'location'],
    filterCols: ['status', 'client_id', 'enquiry_id'],
    writable: ['external_ref', 'quote_number', 'enquiry_id', 'client_id', 'package_id', 'package_version_id', 'package_version_number', 'package_name', 'event_name', 'event_type', 'event_date', 'location', 'current_revision', 'subtotal_paise', 'discount_paise', 'tax_pct', 'tax_rule_version', 'tax_paise', 'total_paise', 'status', 'valid_until', 'notes']
  },
  bookings: {
    softDelete: true,
    orderBy: 'created_at DESC',
    searchCols: ['booking_code', 'package_name'],
    filterCols: ['status', 'client_id'],
    writable: ['external_ref', 'booking_code', 'client_id', 'enquiry_id', 'quotation_id', 'package_id', 'package_version_id', 'package_version_number', 'package_name', 'status', 'total_paise', 'notes']
  },
  events: {
    softDelete: true,
    orderBy: 'event_date ASC',
    searchCols: ['name', 'location', 'package_name'],
    filterCols: ['status', 'client_id'],
    writable: ['external_ref', 'booking_id', 'client_id', 'quotation_id', 'package_id', 'package_version_number', 'name', 'location', 'package_name', 'event_date', 'dates', 'total_paise', 'status', 'notes', 'completed_at']
  },
  freelancers: {
    softDelete: true,
    orderBy: 'name ASC',
    searchCols: ['name', 'specialty', 'city', 'phone'],
    filterCols: ['status', 'city'],
    writable: ['external_ref', 'name', 'specialty', 'phone', 'email', 'city', 'default_rate_paise', 'rate_unit', 'status', 'notes']
  },
  editors: {
    softDelete: true,
    orderBy: 'name ASC',
    searchCols: ['name', 'specialty', 'city', 'phone'],
    filterCols: ['status', 'city'],
    writable: ['external_ref', 'name', 'specialty', 'phone', 'email', 'city', 'default_rate_paise', 'rate_unit', 'status', 'notes']
  },
  vendors: {
    softDelete: true,
    orderBy: 'name ASC',
    searchCols: ['name', 'specialty', 'city', 'phone'],
    filterCols: ['status', 'city'],
    writable: ['external_ref', 'name', 'specialty', 'phone', 'email', 'city', 'default_rate_paise', 'rate_unit', 'status', 'notes']
  },
  invoices: {
    softDelete: true,
    orderBy: 'issued_at DESC',
    searchCols: ['invoice_number', 'notes'],
    filterCols: ['status', 'event_id', 'client_id'],
    writable: ['external_ref', 'invoice_number', 'event_id', 'booking_id', 'client_id', 'coupon_id', 'subtotal_paise', 'discount_paise', 'tax_pct', 'tax_rule_version', 'tax_paise', 'total_paise', 'paid_paise', 'currency', 'status', 'due_date', 'notes']
  },
  payments: {
    softDelete: false,
    orderBy: 'payment_date DESC, created_at DESC',
    searchCols: ['method', 'transaction_ref', 'note'],
    filterCols: ['event_id', 'client_id', 'invoice_id', 'method'],
    writable: ['external_ref', 'event_id', 'booking_id', 'invoice_id', 'client_id', 'amount_paise', 'currency', 'method', 'payment_date', 'transaction_ref', 'note', 'recorded_by']
  },
  expenses: {
    softDelete: true,
    orderBy: 'expense_date DESC, created_at DESC',
    searchCols: ['category', 'description', 'reference'],
    filterCols: ['category', 'event_id', 'vendor_id'],
    writable: ['external_ref', 'category', 'event_id', 'vendor_id', 'description', 'amount_paise', 'currency', 'method', 'expense_date', 'reference', 'notes', 'recorded_by']
  },
  coupons: {
    softDelete: true,
    orderBy: 'created_at DESC',
    searchCols: ['code'],
    filterCols: ['is_active', 'discount_type'],
    writable: ['code', 'discount_type', 'discount_value', 'max_discount_paise', 'min_order_paise', 'usage_limit', 'used_count', 'valid_from', 'valid_until', 'is_active']
  },
  photo_assets: {
    softDelete: false,
    orderBy: 'created_at DESC',
    searchCols: ['original_filename', 'format', 'camera', 'lens'],
    filterCols: ['event_id', 'client_id', 'format'],
    writable: ['external_ref', 'event_id', 'client_id', 'original_filename', 'format', 'file_size_mb', 'resolution', 'camera', 'lens', 'shot_date', 'storage_path', 'checksum', 'locked_original', 'current_version', 'versions']
  }
};

function metaFor(table) {
  const meta = TABLE_ALLOWLIST[table];
  if (!meta) throw new Error(`Unsupported repository table: ${table}`);
  return meta;
}

class PostgresDataRepository extends IDataRepository {
  async exec(sql, params = [], client = null) {
    return client ? client.query(sql, params) : query(sql, params);
  }

  async findById(table, id, client = null) {
    const meta = metaFor(table);
    const soft = meta.softDelete ? ' AND deleted_at IS NULL' : '';
    const res = await this.exec(`SELECT * FROM ${table} WHERE id = $1${soft}`, [id], client);
    return res.rows[0] || null;
  }

  async findMany(table, { search = '', filters = {}, limit = 25, offset = 0 } = {}, client = null) {
    const meta = metaFor(table);
    const where = [];
    const params = [];

    if (meta.softDelete) where.push('deleted_at IS NULL');

    for (const col of meta.filterCols) {
      if (filters[col] !== undefined && filters[col] !== '') {
        params.push(filters[col]);
        where.push(`${col} = $${params.length}`);
      }
    }

    if (search && meta.searchCols.length) {
      params.push(`%${String(search).trim()}%`);
      const pIdx = params.length;
      where.push(`(${meta.searchCols.map(c => `${c} ILIKE $${pIdx}`).join(' OR ')})`);
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const countRes = await this.exec(`SELECT COUNT(*)::int AS total FROM ${table} ${whereSql}`, params, client);
    const total = countRes.rows[0].total;

    params.push(limit, offset);
    const rowsRes = await this.exec(
      `SELECT * FROM ${table} ${whereSql} ORDER BY ${meta.orderBy} LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
      client
    );
    return { rows: rowsRes.rows, total };
  }

  async create(table, data, client = null) {
    const meta = metaFor(table);
    const cols = [];
    const placeholders = [];
    const values = [];

    for (const col of meta.writable) {
      if (data[col] !== undefined) {
        cols.push(col);
        values.push(data[col]);
        placeholders.push(`$${values.length}`);
      }
    }

    if (!cols.length) throw new Error(`No writable fields provided for ${table}`);
    const res = await this.exec(
      `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders.join(', ')}) RETURNING *`,
      values,
      client
    );
    return res.rows[0];
  }

  async update(table, id, patch, client = null) {
    const meta = metaFor(table);
    const sets = [];
    const values = [];

    for (const col of meta.writable) {
      if (patch[col] !== undefined) {
        values.push(patch[col]);
        sets.push(`${col} = $${values.length}`);
      }
    }
    if (!sets.length) return this.findById(table, id, client);
    sets.push('updated_at = NOW()');
    values.push(id);
    const soft = meta.softDelete ? ' AND deleted_at IS NULL' : '';
    const res = await this.exec(
      `UPDATE ${table} SET ${sets.join(', ')} WHERE id = $${values.length}${soft} RETURNING *`,
      values,
      client
    );
    return res.rows[0] || null;
  }

  async softDelete(table, id, client = null) {
    const meta = metaFor(table);
    if (!meta.softDelete) throw new Error(`Table ${table} does not support soft delete`);
    const res = await this.exec(
      `UPDATE ${table} SET deleted_at = NOW(), updated_at = NOW() WHERE id = $1 AND deleted_at IS NULL RETURNING id`,
      [id],
      client
    );
    return res.rowCount > 0;
  }

  async withTransaction(fn) {
    return withTransaction(fn);
  }
}

module.exports = { PostgresDataRepository, TABLE_ALLOWLIST };
