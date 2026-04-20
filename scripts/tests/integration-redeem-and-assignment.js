import assert from "node:assert/strict";
import SQLiteService from "../../src/shared/database/SQLiteService.js";
import BotProfileManager from "../../src/MainController/managers/BotProfileManager.js";
import LicenseManager from "../../src/MainController/managers/LicenseManager.js";
import SubscriptionManager from "../../src/MainController/managers/SubscriptionManager.js";
import TokenManager from "../../src/MainController/managers/TokenManager.js";
import LicenseService from "../../src/MainController/services/LicenseService.js";
import ProfileService from "../../src/MainController/services/ProfileService.js";
import SubscriptionBotService from "../../src/MainController/services/SubscriptionBotService.js";
import {
  applyTestEncryptionEnv,
  cleanupTempDatabase,
  createAuditManagerStub,
  createTempDatabase,
} from "./helpers.js";

applyTestEncryptionEnv();

let dbPath = null;

try {
  ({ dbPath } = await createTempDatabase("integration-redeem-assignment"));

  const auditManager = createAuditManagerStub();
  const startCalls = [];
  const mainController = {
    auditManager,
    integrityService: {
      async repairTokenStateDrift() {
        return { repaired: 0, broken: 0, detached: 0 };
      },
      async runAllChecks() {
        return { ok: true, issues: [] };
      },
    },
    notificationService: {
      async notifyCodeCreated() {},
      async notifyCodeExhausted() {},
    },
    subControllerManager: {
      async startBotInServer(botId, serverId, subscription, context) {
        startCalls.push({
          botId,
          serverId,
          subscriptionId: subscription.id,
          source: context?.source || null,
        });
      },
      async stopBotInServer() {},
      async sendProfileUpdate() {},
    },
  };

  mainController.subscriptionManager = new SubscriptionManager(mainController);
  mainController.subscriptionManager.startMonitoring = async () => {};
  await mainController.subscriptionManager.initialize();

  mainController.botProfileManager = new BotProfileManager(mainController);
  await mainController.botProfileManager.initialize();

  mainController.profileService = new ProfileService(mainController);
  await mainController.profileService.initialize();

  mainController.tokenManager = new TokenManager(mainController);
  await mainController.tokenManager.initialize();

  mainController.subscriptionBotService = new SubscriptionBotService(
    mainController,
  );
  await mainController.subscriptionBotService.initialize();

  mainController.licenseManager = new LicenseManager(mainController);
  await mainController.licenseManager.initialize();

  mainController.licenseService = new LicenseService(mainController);
  await mainController.licenseService.initialize();

  const subscription =
    await mainController.subscriptionManager.createSubscriptionContainer(
      "owner_integration",
      "guild_integration",
      "30d",
      1,
      "?",
    );

  await mainController.tokenManager.addTokenToStock(
    "bot_redeem",
    "discord-secret-redeem",
    "owner_integration",
    "integration-pool",
  );

  const license = await mainController.licenseManager.createLicense(
    "30d",
    1,
    "integration",
    "owner_integration",
    1,
  );

  const consumed = await mainController.licenseService.consumeForCreate({
    code: license.code,
    actorUserId: "owner_integration",
    beneficiaryUserId: "owner_integration",
    subscriptionId: subscription.id,
    maxBots: 1,
  });
  assert.ok(consumed.usageId > 0);

  const botIds = await mainController.subscriptionBotService.provisionBots({
    subscriptionId: subscription.id,
    quantity: 1,
    actorUserId: "owner_integration",
  });
  assert.deepEqual(botIds, ["bot_redeem"]);

  const refreshedSubscription =
    await mainController.subscriptionManager.getSubscription(subscription.id);
  assert.equal(refreshedSubscription.bots.length, 1);
  assert.equal(refreshedSubscription.bots[0].botId, "bot_redeem");

  const assignedToken =
    mainController.tokenManager.tokenRepository.findByAssignedBotId(
      "bot_redeem",
    );
  assert.equal(assignedToken.status, "assigned");
  assert.equal(assignedToken.subscription_id, subscription.id);

  const usageRows =
    mainController.licenseManager.licenseRepository.listUsageByCode(
      license.code,
      5,
    );
  assert.equal(usageRows.length, 1);
  assert.equal(usageRows[0].subscription_id, subscription.id);
  assert.equal(usageRows[0].beneficiary_user_id, "owner_integration");

  const profile =
    await mainController.botProfileManager.getBotProfile("bot_redeem");
  assert.equal(profile.name, "Music Bot deem");
  assert.equal(profile.activity, "DevRoots Studio");

  assert.equal(startCalls.length, 1);
  assert.equal(startCalls[0].botId, "bot_redeem");
  assert.equal(startCalls[0].subscriptionId, subscription.id);
  assert.equal(startCalls[0].source, "subscription_bot_provision");

  const stockStatus = await mainController.tokenManager.getStockStatus();
  assert.equal(stockStatus.available, 0);
  assert.equal(stockStatus.used, 1);

  console.log("integration-redeem-and-assignment-ok");
} finally {
  if (dbPath) {
    cleanupTempDatabase(dbPath);
  } else {
    SQLiteService.close();
  }
}
