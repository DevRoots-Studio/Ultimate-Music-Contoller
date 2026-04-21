import assert from "node:assert/strict";
import SQLiteService from "../../src/shared/database/SQLiteService.js";
import BotProfileManager from "../../src/MainController/managers/BotProfileManager.js";
import LicenseManager from "../../src/MainController/managers/LicenseManager.js";
import SubscriptionManager from "../../src/MainController/managers/SubscriptionManager.js";
import TokenManager from "../../src/MainController/managers/TokenManager.js";
import BotControlService from "../../src/MainController/services/BotControlService.js";
import LicenseService from "../../src/MainController/services/LicenseService.js";
import NotificationService from "../../src/MainController/services/NotificationService.js";
import ProfileService from "../../src/MainController/services/ProfileService.js";
import SubscriptionBotService from "../../src/MainController/services/SubscriptionBotService.js";
import { NOTIFICATION_EVENT_TYPES } from "../../src/shared/utils/constants.js";
import {
  MUSIC_BOT_INVITE_PERMISSIONS,
  buildBotInvite,
  resolveInviteRecipientUserIds,
} from "../../src/shared/utils/botInvite.js";
import {
  applyTestEncryptionEnv,
  cleanupTempDatabase,
  createAuditManagerStub,
  createTempDatabase,
} from "./helpers.js";

applyTestEncryptionEnv();

function createFakeDiscordClient(sentMessages) {
  return {
    user: {
      displayAvatarURL() {
        return "https://example.com/controller.png";
      },
    },
    users: {
      async fetch(id) {
        return {
          id,
          username: `Bot ${id.slice(-4)}`,
          displayAvatarURL() {
            return `https://example.com/${id}.png`;
          },
          async send(payload) {
            sentMessages.push({ userId: id, payload });
          },
        };
      },
    },
  };
}

function collectLinkButtons(payload) {
  const urls = [];

  const visit = (component) => {
    const json =
      typeof component?.toJSON === "function" ? component.toJSON() : component;
    if (!json || typeof json !== "object") {
      return;
    }

    if (typeof json.url === "string") {
      urls.push(json.url);
    }

    if (Array.isArray(json.components)) {
      for (const child of json.components) {
        visit(child);
      }
    }
  };

  for (const component of payload?.components || []) {
    visit(component);
  }

  return urls;
}

async function runNotificationServiceAssertions() {
  let dbPath = null;

  try {
    ({ dbPath } = await createTempDatabase("invite-delivery"));

    const sentMessages = [];
    const auditManager = createAuditManagerStub();
    const mainController = {
      sqliteService: SQLiteService,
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
    const subscription =
      await mainController.subscriptionManager.createSubscriptionContainer(
      "owner_notify",
      "guild_notify",
      "30d",
      1,
      "!",
    );

    const notificationService = new NotificationService(mainController);
    await notificationService.initialize(createFakeDiscordClient(sentMessages));

    const inviteUrl = buildBotInvite({
      botId: "111111111111111111",
      guildId: "222222222222222222",
    });
    const parsedInvite = new URL(inviteUrl);
    assert.equal(parsedInvite.origin, "https://discord.com");
    assert.equal(parsedInvite.pathname, "/oauth2/authorize");
    assert.equal(
      parsedInvite.searchParams.get("client_id"),
      "111111111111111111",
    );
    assert.equal(parsedInvite.searchParams.get("scope"), "bot");
    assert.equal(
      parsedInvite.searchParams.get("guild_id"),
      "222222222222222222",
    );
    assert.equal(
      parsedInvite.searchParams.get("disable_guild_select"),
      "false",
    );
    assert.equal(
      parsedInvite.searchParams.get("permissions"),
      MUSIC_BOT_INVITE_PERMISSIONS.bitfield.toString(),
    );

    assert.deepEqual(
      resolveInviteRecipientUserIds({
        ownerUserId: "owner_notify",
        actorUserId: "owner_notify",
      }),
      ["owner_notify"],
    );
    assert.deepEqual(
      resolveInviteRecipientUserIds({
        ownerUserId: "owner_notify",
        actorUserId: "actor_notify",
      }),
      ["owner_notify", "actor_notify"],
    );

    await notificationService.notifyBotInvitesReady({
      recipientUserIds: ["owner_notify", "actor_notify", "owner_notify"],
      subscriptionId: subscription.id,
      guildId: "guild_notify",
      botIds: ["111111111111111111", "222222222222222222"],
      actorUserId: "actor_notify",
      source: "redeem_create",
    });

    assert.equal(sentMessages.length, 2);

    for (const message of sentMessages) {
      const linkUrls = collectLinkButtons(message.payload);
      assert.equal(linkUrls.length, 2);
      assert.ok(
        linkUrls.every((url) => url.includes("oauth2/authorize")),
        "Invite payload should contain OAuth invite buttons",
      );
      assert.ok(
        JSON.stringify(message.payload).includes(subscription.id),
        "Subscription id should be present in the DM payload",
      );
      assert.ok(
        !JSON.stringify(message.payload).includes("discord-secret"),
        "Secret data must not leak into invite notifications",
      );
    }

    const notifications = await notificationService.listRecentNotifications(
      10,
      NOTIFICATION_EVENT_TYPES.BOT_INVITES_READY,
    );
    assert.equal(notifications.length, 2);
    assert.ok(
      notifications.every((entry) => entry.type === NOTIFICATION_EVENT_TYPES.BOT_INVITES_READY),
    );
    const serializedPayload = notifications
      .map((entry) => entry.payload_json || entry.details || "")
      .join("\n");
    assert.ok(serializedPayload.includes("inviteUrl"));
    assert.ok(!serializedPayload.includes("discord-secret"));

    const inviteAuditEntries = auditManager.calls.filter(
      (entry) => entry.action === "Bot Invite Links Sent",
    );
    assert.equal(inviteAuditEntries.length, 1);
    assert.equal(inviteAuditEntries[0].details.source, "redeem_create");
  } finally {
    if (dbPath) {
      cleanupTempDatabase(dbPath);
    } else {
      SQLiteService.close();
    }
  }
}

async function runProvisioningAssertions() {
  let dbPath = null;

  try {
    ({ dbPath } = await createTempDatabase("invite-provisioning"));

    const auditManager = createAuditManagerStub();
    const inviteCalls = [];
    const legacyBotCreatedCalls = [];
    let shouldFailStart = false;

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
        async notifyBotCreated(...args) {
          legacyBotCreatedCalls.push(args);
        },
        async notifyBotInvitesReady(payload) {
          inviteCalls.push(payload);
        },
      },
      subControllerManager: {
        async startBotInServer() {
          if (shouldFailStart) {
            throw new Error("boom");
          }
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

    mainController.botControlService = new BotControlService(mainController);
    await mainController.botControlService.initialize();

    mainController.licenseManager = new LicenseManager(mainController);
    await mainController.licenseManager.initialize();

    mainController.licenseService = new LicenseService(mainController);
    await mainController.licenseService.initialize();

    const redeemSubscription =
      await mainController.subscriptionManager.createSubscriptionContainer(
        "owner_redeem",
        "guild_redeem",
        "30d",
        1,
        "!",
      );
    await mainController.tokenManager.addTokenToStock(
      "bot_redeem_invite",
      "discord-secret-redeem-invite",
      "owner_redeem",
      "invite-pool",
    );
    const redeemLicense = await mainController.licenseManager.createLicense(
      "30d",
      1,
      "invite",
      "owner_redeem",
      1,
    );
    await mainController.licenseService.consumeForCreate({
      code: redeemLicense.code,
      actorUserId: "actor_redeem",
      beneficiaryUserId: "owner_redeem",
      subscriptionId: redeemSubscription.id,
      maxBots: 1,
    });

    await mainController.subscriptionBotService.provisionBots({
      subscriptionId: redeemSubscription.id,
      quantity: 1,
      actorUserId: "actor_redeem",
      ownerId: "owner_redeem",
      serverId: "guild_redeem",
      source: "redeem_create",
    });

    assert.equal(inviteCalls.length, 1);
    assert.deepEqual(inviteCalls[0].recipientUserIds, [
      "owner_redeem",
      "actor_redeem",
    ]);
    assert.equal(inviteCalls[0].source, "redeem_create");
    assert.equal(legacyBotCreatedCalls.length, 0);

    const dashboardSubscription =
      await mainController.subscriptionManager.createSubscriptionContainer(
        "owner_dashboard",
        "guild_dashboard",
        "30d",
        1,
        "?",
      );
    await mainController.tokenManager.addTokenToStock(
      "bot_dashboard_invite",
      "discord-secret-dashboard",
      "owner_dashboard",
      "invite-pool",
    );

    await mainController.subscriptionBotService.provisionBots({
      subscriptionId: dashboardSubscription.id,
      quantity: 1,
      actorUserId: "admin_dashboard",
      ownerId: "owner_dashboard",
      serverId: "guild_dashboard",
      source: "dashboard_add_bot",
    });

    assert.equal(inviteCalls.length, 2);
    assert.deepEqual(inviteCalls[1].recipientUserIds, [
      "owner_dashboard",
      "admin_dashboard",
    ]);
    assert.equal(inviteCalls[1].source, "dashboard_add_bot");

    const systemSubscription =
      await mainController.subscriptionManager.createSubscriptionContainer(
        "owner_system",
        "guild_system",
        "30d",
        1,
        "#",
      );
    await mainController.tokenManager.addTokenToStock(
      "bot_system_invite",
      "discord-secret-system",
      "owner_system",
      "invite-pool",
    );

    const systemCreate = await mainController.botControlService.createBot({
      subscriptionId: systemSubscription.id,
      quantity: 1,
      actorUserId: "system_owner",
    });

    assert.deepEqual(systemCreate.botIds, ["bot_system_invite"]);
    assert.equal(inviteCalls.length, 3);
    assert.deepEqual(inviteCalls[2].recipientUserIds, [
      "owner_system",
      "system_owner",
    ]);
    assert.equal(inviteCalls[2].source, "system_bot_create");

    const failedSubscription =
      await mainController.subscriptionManager.createSubscriptionContainer(
        "owner_fail",
        "guild_fail",
        "30d",
        1,
        "$",
      );
    await mainController.tokenManager.addTokenToStock(
      "bot_fail_invite",
      "discord-secret-fail",
      "owner_fail",
      "invite-pool",
    );

    shouldFailStart = true;
    await assert.rejects(
      mainController.subscriptionBotService.provisionBots({
        subscriptionId: failedSubscription.id,
        quantity: 1,
        actorUserId: "actor_fail",
        ownerId: "owner_fail",
        serverId: "guild_fail",
        source: "dashboard_add_bot",
      }),
      /boom/,
    );
    shouldFailStart = false;

    assert.equal(inviteCalls.length, 3);
  } finally {
    if (dbPath) {
      cleanupTempDatabase(dbPath);
    } else {
      SQLiteService.close();
    }
  }
}

await runNotificationServiceAssertions();
await runProvisioningAssertions();

console.log("invite-delivery-ok");
