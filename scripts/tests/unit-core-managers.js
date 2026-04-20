import assert from "node:assert/strict";
import SQLiteService from "../../src/shared/database/SQLiteService.js";
import LicenseManager from "../../src/MainController/managers/LicenseManager.js";
import SubscriptionManager from "../../src/MainController/managers/SubscriptionManager.js";
import TokenManager from "../../src/MainController/managers/TokenManager.js";
import {
  applyTestEncryptionEnv,
  cleanupTempDatabase,
  createAuditManagerStub,
  createTempDatabase,
} from "./helpers.js";

applyTestEncryptionEnv();

let dbPath = null;

try {
  ({ dbPath } = await createTempDatabase("unit-core-managers"));

  const auditManager = createAuditManagerStub();
  const mainController = {
    auditManager,
    notificationService: {
      async notifyCodeCreated() {},
      async notifyCodeExhausted() {},
    },
    integrityService: {
      async repairTokenStateDrift() {
        return { repaired: 0, broken: 0, detached: 0 };
      },
      async runAllChecks() {
        return { ok: true, issues: [] };
      },
    },
  };

  mainController.subscriptionManager = new SubscriptionManager(mainController);
  mainController.subscriptionManager.startMonitoring = async () => {};
  await mainController.subscriptionManager.initialize();

  mainController.licenseManager = new LicenseManager(mainController);
  await mainController.licenseManager.initialize();

  mainController.tokenManager = new TokenManager(mainController);
  await mainController.tokenManager.initialize();

  const subscription =
    await mainController.subscriptionManager.createSubscriptionContainer(
      "owner_unit",
      "guild_unit",
      "7d",
      2,
      "!",
    );
  assert.equal(subscription.ownerId, "owner_unit");
  assert.equal(subscription.serverId, "guild_unit");
  assert.equal(subscription.maxBots, 2);
  assert.equal(subscription.status, "active");

  const license = await mainController.licenseManager.createLicense(
    "1d",
    2,
    "unit note",
    "owner_unit",
    3,
  );
  assert.equal(license.maxBotsPerUse, 3);
  const validation = await mainController.licenseManager.validateLicense(
    license.code,
    "beneficiary_unit",
  );
  assert.equal(validation.valid, true);
  assert.equal(validation.maxBots, 3);

  const consumed = await mainController.licenseManager.consumeLicenseUsage({
    code: license.code,
    actorUserId: "owner_unit",
    beneficiaryUserId: "beneficiary_unit",
    subscriptionId: subscription.id,
    operation: "create_subscription",
  });
  assert.ok(consumed.usageId > 0);

  const updatedLicense =
    mainController.licenseManager.licenseRepository.findByCode(license.code);
  assert.equal(updatedLicense.usedCount, 1);

  await mainController.tokenManager.addTokenToStock(
    "bot_unit",
    "discord-secret-unit",
    "owner_unit",
    "unit-pool",
  );

  const availableToken = await mainController.tokenManager.getAvailableToken();
  assert.equal(availableToken.client_id, "bot_unit");

  await mainController.subscriptionManager.addBotToSubscription(
    subscription.id,
    "bot_unit",
    "guild_unit",
  );
  await mainController.tokenManager.assignTokenToBot(availableToken.id, "bot_unit");

  const assignedToken =
    mainController.tokenManager.tokenRepository.findByAssignedBotId("bot_unit");
  assert.equal(assignedToken.status, "assigned");
  assert.equal(assignedToken.subscription_id, subscription.id);

  const decryptedToken = await mainController.tokenManager.getToken("bot_unit");
  assert.equal(decryptedToken, "discord-secret-unit");

  const poolHealth = await mainController.tokenManager.getPoolHealth();
  assert.equal(poolHealth.stock.total, 1);
  assert.equal(poolHealth.stock.used, 1);
  assert.equal(poolHealth.integrity.ok, true);

  console.log("unit-core-managers-ok");
} finally {
  if (dbPath) {
    cleanupTempDatabase(dbPath);
  } else {
    SQLiteService.close();
  }
}
