'use strict';

/** @interface */
class IEmailProvider {
  async sendEmail(_opts) { throw new Error('Email provider adapter not configured'); }
}

module.exports = { IEmailProvider };
