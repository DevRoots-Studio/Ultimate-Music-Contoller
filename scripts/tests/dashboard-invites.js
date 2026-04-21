import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import path from "node:path";
import SQLiteService from "../../src/shared/database/SQLiteService.js";
import InviteService from "../../src/MainController/services/InviteService.js";
import SubscriptionManager from "../../src/MainController/managers/SubscriptionManager.js";
import BotProfileManager from "../../src/MainController/managers/BotProfileManager.js";
import {
  applyTestEncryptionEnv,
  cleanupTempDatabase,
  createAuditManagerStub,
  createTempDatabase,
} from "./helpers.js";

applyTestEncryptionEnv();

function toJson(component) {
  return typeof component?.toJSON === "function" ? component.toJSON() : component;
}

function collectButtons(payload) {
  const buttons = [];

  const visit = (component) => {
    const json = toJson(component);
    if (!json || typeof json !== "object") {
      return;
    }

    if (typeof json.style === "number" && (json.custom_id || json.url)) {
      buttons.push(json);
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

  return buttons;
}

function createInteraction(overrides = {}) {
  return {
    user: { id: "owner_dash" },
    guildId: "guild_dash",
    customId: "",
    values: [],
    deferred: false,
    replied: false,
    deferredUpdate: false,
    lastReply: null,
    lastEditReply: null,
    followUps: [],
    isButton: () => false,
    isModalSubmit: () => false,
    isStringSelectMenu: () => false,
    async deferReply() {
      this.deferred = true;
    },
    async deferUpdate() {
      this.deferredUpdate = true;
    },
    async reply(payload) {
      this.replied = true;
      this.lastReply = payload;
      return payload;
    },
    async editReply(payload) {
      this.replied = true;
      this.lastEditReply = payload;
      return payload;
    },
    async followUp(payload) {
      this.followUps.push(payload);
      return payload;
    },
    ...overrides,
  };
}

async function importFresh(filePath, suffix) {
  const moduleUrl = pathToFileURL(filePath);
  moduleUrl.searchParams.set("dashboardinvites", `${Date.now()}_${suffix}`);
  return import(moduleUrl.href);
}

async function main() {
  let dbPath = null;

  try {
    ({ dbPath } = await createTempDatabase("dashboard-invites"));

    const auditManager = createAuditManagerStub();
    const mainController = {
      sqliteService: SQLiteService,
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
      client: {
        users: {
          async fetch(botId) {
            return { username: `Fetched ${botId.slice(-4)}` };
          },
        },
      },
    };

    mainController.subscriptionManager = new SubscriptionManager(mainController);
    mainController.subscriptionManager.startMonitoring = async () => {};
    await mainController.subscriptionManager.initialize();

    mainController.botProfileManager = new BotProfileManager(mainController);
    await mainController.botProfileManager.initialize();

    mainController.inviteService = new InviteService(mainController);
    await mainController.inviteService.initialize();

    const subscription =
      await mainController.subscriptionManager.createSubscriptionContainer(
        "owner_dash",
        "guild_dash",
        "30d",
        25,
        "!",
      );

    const botIds = Array.from({ length: 25 }, (_, index) =>
      `9${String(index + 1).padStart(17, "0")}`,
    );

    for (const botId of botIds) {
      await mainController.subscriptionManager.addBotToSubscription(
        subscription.id,
        botId,
        "guild_dash",
      );
      await mainController.botProfileManager.updateBotProfile(botId, {
        name: `Dashboard Bot ${botId.slice(-4)}`,
      });
    }

    const singleInvite = await mainController.inviteService.getBotInvite(
      botIds[0],
    );
    assert.equal(singleInvite.subscriptionId, subscription.id);
    assert.equal(singleInvite.guildId, "guild_dash");
    assert.ok(singleInvite.inviteUrl.includes("oauth2/authorize"));

    const subscriptionInvites =
      await mainController.inviteService.getSubscriptionInvites(
        subscription.id,
      );
    assert.equal(subscriptionInvites.length, 25);
    assert.ok(
      subscriptionInvites.every((invite) => invite.subscriptionId === subscription.id),
    );

    const { default: dashboardHandler } = await importFresh(
      path.resolve(
        "src/MainController/events/interactionCreate/dashboardHandler.js",
      ),
      "handler",
    );

    mainController.authorizationService = {
      async resolveInteractionActor() {
        return {
          capabilitySet: new Set(["subscription.manage", "subscription.bot.operate"]),
        };
      },
      hasCapability(actor, capability) {
        return actor.capabilitySet.has(capability);
      },
      async requireSubscriptionCapability(interaction, capability, options = {}) {
        const actor = {
          subscription: { id: options.subscriptionId || "sub" },
          capabilitySet: new Set(["subscription.manage", "subscription.bot.operate"]),
        };
        if (!actor.capabilitySet.has(capability)) {
          await interaction.editReply(options.denyMessage);
          return null;
        }
        return actor;
      },
    };

    const viewInteraction = createInteraction({
      customId: "dash_view_subs",
      isButton: () => true,
    });
    mainController.subscriptionManager.getUserSubscriptions = async () => [
      subscription,
    ];
    await dashboardHandler(viewInteraction, { mainController });

    const subscriptionViewInteraction = createInteraction({
      customId: "dashboard_select_sub",
      values: [subscription.id],
      isStringSelectMenu: () => true,
    });
    await dashboardHandler(subscriptionViewInteraction, { mainController });

    const subscriptionButtons = collectButtons(
      subscriptionViewInteraction.lastEditReply,
    );
    const linkButtons = subscriptionButtons.filter((button) => button.url);
    const copyAllButton = subscriptionButtons.find(
      (button) => button.custom_id === `dash_copy_sub_invites_${subscription.id}`,
    );
    assert.equal(linkButtons.length, 25);
    assert.ok(copyAllButton, "Subscription invite copy button should exist");

    const botViewInteraction = createInteraction({
      customId: "dashboard_select_bot",
      values: [botIds[0]],
      isStringSelectMenu: () => true,
    });
    await dashboardHandler(botViewInteraction, { mainController });

    const botButtons = collectButtons(botViewInteraction.lastEditReply);
    assert.ok(
      botButtons.some((button) => button.url && button.label === "Open Invite"),
      "Bot view should include an invite link button",
    );
    assert.ok(
      botButtons.some(
        (button) => button.custom_id === `dash_copy_invite_${botIds[0]}`,
      ),
      "Bot view should include a copy invite button",
    );

    const copyBotInteraction = createInteraction({
      customId: `dash_copy_invite_${botIds[0]}`,
      isButton: () => true,
    });
    await dashboardHandler(copyBotInteraction, { mainController });
    assert.ok(
      copyBotInteraction.lastEditReply.content.includes(subscription.id),
      "Bot invite copy response should include subscription metadata",
    );
    assert.ok(
      copyBotInteraction.lastEditReply.content.includes("oauth2/authorize"),
      "Bot invite copy response should include the raw invite URL",
    );
    assert.ok(
      !copyBotInteraction.lastEditReply.content.includes("discord-secret"),
      "Bot invite copy response must not leak secrets",
    );

    const copySubscriptionInteraction = createInteraction({
      customId: `dash_copy_sub_invites_${subscription.id}`,
      isButton: () => true,
    });
    await dashboardHandler(copySubscriptionInteraction, { mainController });
    const copySubscriptionPayloads = [
      copySubscriptionInteraction.lastEditReply,
      ...copySubscriptionInteraction.followUps,
    ];
    assert.ok(
      copySubscriptionPayloads.length >= 2,
      "Subscription invite copy should split long payloads into multiple messages",
    );
    assert.ok(
      copySubscriptionPayloads.every((payload) =>
        payload.content.includes("oauth2/authorize"),
      ),
      "Every subscription invite chunk should contain raw invite URLs",
    );

    const unauthorizedInteraction = createInteraction({
      customId: `dash_copy_invite_${botIds[0]}`,
      isButton: () => true,
    });
    mainController.authorizationService.requireSubscriptionCapability =
      async (interaction, _capability, options = {}) => {
        await interaction.editReply(options.denyMessage);
        return null;
      };
    await dashboardHandler(unauthorizedInteraction, { mainController });
    assert.equal(
      unauthorizedInteraction.lastEditReply,
      "❌ You do not have permission to retrieve this bot invite.",
    );

    console.log("dashboard-invites-ok");
  } finally {
    if (dbPath) {
      cleanupTempDatabase(dbPath);
    } else {
      SQLiteService.close();
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
