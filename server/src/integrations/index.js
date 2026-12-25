'use strict';

const env = require('../config/env');
const { IObjectStorage } = require('./IObjectStorage');
const { IEmailProvider } = require('./IEmailProvider');
const { IMessagingProvider } = require('./IMessagingProvider');
const { IPaymentGateway } = require('./IPaymentGateway');
const { IBackupService } = require('./IBackupService');

class UnconfiguredObjectStorage extends IObjectStorage {}
class UnconfiguredEmailProvider extends IEmailProvider {}
class UnconfiguredMessagingProvider extends IMessagingProvider {}
class UnconfiguredPaymentGateway extends IPaymentGateway {}
class UnconfiguredBackupService extends IBackupService {}

module.exports = {
  config: env.adapters,
  objectStorage: new UnconfiguredObjectStorage(),
  emailProvider: new UnconfiguredEmailProvider(),
  messagingProvider: new UnconfiguredMessagingProvider(),
  paymentGateway: new UnconfiguredPaymentGateway(),
  backupService: new UnconfiguredBackupService()
};
