'use strict';

/** @interface */
class IPaymentGateway {
  async createCheckoutOrder(_opts) { throw new Error('Payment gateway adapter not configured'); }
  verifyWebhookSignature(_payload, _sig) { throw new Error('Payment gateway adapter not configured'); }
}

module.exports = { IPaymentGateway };
