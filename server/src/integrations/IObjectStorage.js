'use strict';

/** @interface */
class IObjectStorage {
  async putObject(_key, _buffer, _meta) { throw new Error('Object storage adapter not configured'); }
  async getSignedUrl(_key, _ttlSeconds) { throw new Error('Object storage adapter not configured'); }
  async deleteObject(_key) { throw new Error('Object storage adapter not configured'); }
}

module.exports = { IObjectStorage };
