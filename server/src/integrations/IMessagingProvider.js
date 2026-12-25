'use strict';

/** @interface */
class IMessagingProvider {
  async sendWhatsApp(_opts) { throw new Error('WhatsApp provider adapter not configured'); }
  async sendSms(_opts) { throw new Error('SMS provider adapter not configured'); }
}

module.exports = { IMessagingProvider };
