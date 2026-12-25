'use strict';

/**
 * Cloud-independent repository interface contract.
 * All business services depend on IDataRepository rather than a specific database engine.
 * @interface
 */
class IDataRepository {
  /** @param {string} _table @param {string} _id */
  async findById(_table, _id) { throw new Error('Not implemented'); }

  /** @param {string} _table @param {object} _options */
  async findMany(_table, _options) { throw new Error('Not implemented'); }

  /** @param {string} _table @param {object} _data @param {object} [_client] */
  async create(_table, _data, _client) { throw new Error('Not implemented'); }

  /** @param {string} _table @param {string} _id @param {object} _patch @param {object} [_client] */
  async update(_table, _id, _patch, _client) { throw new Error('Not implemented'); }

  /** @param {string} _table @param {string} _id @param {object} [_client] */
  async softDelete(_table, _id, _client) { throw new Error('Not implemented'); }

  /** @param {Function} _fn */
  async withTransaction(_fn) { throw new Error('Not implemented'); }
}

module.exports = { IDataRepository };
