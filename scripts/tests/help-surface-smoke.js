import HelpService from "../../src/MainController/services/HelpService.js";

const now = new Date();
const tomorrow = new Date(now.getTime() + 86400000).toISOString();

function createHelpService() {
  return new HelpService({
    authorizationService: {
      resolveInteractionActor: async () => ({ isSystemOwner: true }),
      resolveActorContext: async ({ subscriptionId }) => ({
        isSystemOwner: true,
        subscriptionRole: subscriptionId === "sub_demo" ? "owner" : null,
        capabilitySet: new Set([
          "subscription.manage",
          "subscription.bot.operate",
          "subscription.profile.manage",
        ]),
      }),
      hasCapability(actor, capability) {
        return actor?.capabilitySet?.has?.(capability) || false;
      },
    },
    subscriptionManager: {
      async getUserSubscriptions() {
        return [
          {
            id: "sub_demo",
            owner_id: "123",
            server_id: "456",
            status: "active",
            prefix: "!",
            start_date: now.toISOString(),
            end_date: tomorrow,
            max_bots: 2,
            freeze_used: 0,
            bots: [
              {
                bot_id: "111111111111111111",
                slot_index: 1,
                desired_state: "running",
              },
              {
                bot_id: "222222222222222222",
                slot_index: 2,
                desired_state: "running",
              },
            ],
          },
        ];
      },
      async getSubscription(id) {
        if (
          !["sub_demo", "111111111111111111", "222222222222222222"].includes(id)
        ) {
          return null;
        }

        return {
          id: "sub_demo",
          owner_id: "123",
          server_id: "456",
          status: "active",
          prefix: "!",
          start_date: now.toISOString(),
          end_date: tomorrow,
          max_bots: 2,
          freeze_used: 0,
          bots: [
            {
              bot_id: "111111111111111111",
              slot_index: 1,
              desired_state: "running",
            },
            {
              bot_id: "222222222222222222",
              slot_index: 2,
              desired_state: "running",
            },
          ],
        };
      },
      subscriptionRepository: {
        listAdmins() {
          return [{ user_id: "789" }];
        },
      },
    },
    systemControlService: {
      async getLiveStats() {
        return {
          subscriptions: { active: 1, expired: 0 },
          bots: { total: 2, online: 2, offline: 0 },
          tokens: { stock: { total: 2, available: 0, used: 2 } },
        };
      },
    },
    tokenLifecycleService: {
      async getPoolHealth() {
        return {
          stock: { total: 2, available: 0, used: 2 },
          stateCounts: [{ status: "assigned", count: 2 }],
          integrity: { ok: true, issues: [] },
        };
      },
    },
    botControlService: {
      async inspectBot(id) {
        return {
          botId: id,
          running: true,
          startupError: null,
          subscription: {
            id: "sub_demo",
            owner_id: "123",
            server_id: "456",
            status: "active",
            prefix: "!",
            end_date: tomorrow,
          },
          runtimeConfig: {
            profile: {
              name: `Bot ${id.slice(-4)}`,
              activity: "Music",
              permChannelId: "999",
              tempChannelId: null,
              avatarUrl: "https://example.com/avatar.png",
              bannerUrl: null,
              statusText: null,
              controlPanelImageUrl: null,
            },
          },
          token: {
            client_id: id,
            status: "assigned",
          },
        };
      },
    },
  });
}

async function main() {
  const service = createHelpService();
  await service.initialize();

  const subscriptions =
    await service.mainController.subscriptionManager.getUserSubscriptions();
  const context = {
    userId: "123",
    baseActor: { isSystemOwner: true },
    subscriptions,
    ownedSubscriptions: subscriptions,
    adminSubscriptions: [],
    accessibleBots: [
      { botId: "111111111111111111", subscription: subscriptions[0] },
      { botId: "222222222222222222", subscription: subscriptions[0] },
    ],
  };

  const states = [
    "home",
    "section:subscriptions",
    "subscriptions:mine",
    "subscription:sub_demo",
    "subscription:sub_demo:overview",
    "subscription:sub_demo:bots",
    "subscription:sub_demo:actions",
    "subscription:sub_demo:admins",
    "section:bots",
    "bots:managed",
    "bot:111111111111111111",
    "bot:111111111111111111:overview",
    "bot:111111111111111111:controls",
    "bot:111111111111111111:profile",
    "bot:111111111111111111:routing",
    "section:users",
    "topic:users:music",
    "topic:users:music-playback",
    "topic:users:music-queue",
    "topic:users:music-channel",
    "section:tokens",
    "topic:tokens:health",
    "section:administrators",
    "section:system-owners",
    "topic:system-owners:overview",
    "topic:system-owners:observability",
  ];

  for (const state of states) {
    const node = await service._resolveNode(state, context);
    const payload = service._buildPayload(node);

    if (!payload?.components?.length) {
      throw new Error(`No payload generated for ${state}`);
    }

    const customIds = [];
    const seen = new Set();
    const duplicates = new Set();
    const jsonPayload = payload.components.map((component) => component.toJSON());

    const collectCustomIds = (component) => {
      if (!component || typeof component !== "object") {
        return;
      }

      if (typeof component.custom_id === "string") {
        customIds.push(component.custom_id);
        if (seen.has(component.custom_id)) {
          duplicates.add(component.custom_id);
        } else {
          seen.add(component.custom_id);
        }
      }

      if (Array.isArray(component.components)) {
        for (const child of component.components) {
          collectCustomIds(child);
        }
      }
    };

    for (const component of jsonPayload) {
      collectCustomIds(component);
    }

    if (duplicates.size > 0) {
      throw new Error(
        `Duplicate custom ids for ${state}: ${Array.from(duplicates).join(", ")}`,
      );
    }
  }

  console.log("help-surface-smoke-ok");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
