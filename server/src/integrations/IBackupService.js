'use strict';

/** @interface */
class IBackupService {
  async createBackup(_opts) { throw new Error('Backup adapter not configured'); }
  async listBackups() { return []; }
}

module.exports = { IBackupService };
