import logger from "../../shared/utils/logger.js";
import { resolveInviteRecipientUserIds } from "../../shared/utils/botInvite.js";

class SubscriptionBotService {
  constructor(mainController) {
    this.mainController = mainController;
  }

  async initialize() {
    logger.info(
      "Initializing Subscription Bot Service...",
      "SubscriptionBotService",
    );
    logger.success(
      "Subscription Bot Service initialized",
      "SubscriptionBotService",
    );
  }

  async provisionBots({
    subscriptionId,
    quantity,
    actorUserId = null,
    ownerId = null,
    serverId = null,
    profileTemplate = null,
    auditAction = "Bot Assigned to Subscription",
    source = "subscription_bot_provision",
  }) {
    const requestedQuantity = Number(quantity);
    if (!Number.isInteger(requestedQuantity) || requestedQuantity <= 0) {
      throw new Error("Bot quantity must be a positive integer.");
    }

    const subscription =
      await this.mainController.subscriptionManager.getSubscription(
        subscriptionId,
      );
    if (!subscription) {
      throw new Error("Subscription container not found.");
    }

    const currentBots = subscription.bots || [];
    const maxBots = subscription.max_bots ?? subscription.maxBots ?? 1;
    if (currentBots.length + requestedQuantity > maxBots) {
      throw new Error(
        `Provisioning ${requestedQuantity} bot(s) would exceed the subscription limit of ${maxBots}.`,
      );
    }

    const status =
      await this.mainController.subscriptionManager.checkSubscription(
        subscriptionId,
      );
    if (!status.valid) {
      throw new Error(
        `Cannot provision bots while subscription is ${status.reason}.`,
      );
    }

    const stockStatus = await this.mainController.tokenManager.getStockStatus();
    if (stockStatus.available < requestedQuantity) {
      throw new Error(
        `Insufficient bot stock. Requested ${requestedQuantity}, available ${stockStatus.available}.`,
      );
    }

    const resolvedOwnerId =
      ownerId || subscription.owner_id || subscription.ownerId || actorUserId;
    const resolvedServerId =
      serverId || subscription.server_id || subscription.serverId || null;
    const createdBotIds = [];

    try {
      for (let index = 0; index < requestedQuantity; index += 1) {
        const stockToken =
          await this.mainController.tokenManager.getAvailableToken();
        if (!stockToken) {
          throw new Error("No tokens available in stock.");
        }

        const botId = stockToken.client_id;
        await this.mainController.subscriptionManager.addBotToSubscription(
          subscription.id,
          botId,
          resolvedServerId,
        );
        createdBotIds.push(botId);

        await this.mainController.tokenManager.assignTokenToBot(
          stockToken.id,
          botId,
        );

        await this.mainController.profileService.patchProfile(
          botId,
          this._buildDefaultProfile(botId, profileTemplate),
        );

        const runtimeSubscription =
          await this.mainController.subscriptionManager.getSubscription(
            subscription.id,
          );
        await this.mainController.subControllerManager.startBotInServer(
          botId,
          resolvedServerId,
          runtimeSubscription,
          {
            actorUserId,
            source: "subscription_bot_provision",
            serverId: resolvedServerId,
          },
        );

        if (this.mainController.auditManager) {
          await this.mainController.auditManager.log({
            category: "tokens",
            action: auditAction,
            userId: actorUserId || resolvedOwnerId,
            botId,
            serverId: resolvedServerId,
            details: {
              subscriptionId: subscription.id,
              ownerUserId: resolvedOwnerId,
            },
          });
        }
      }

      const finalSubscription =
        await this.mainController.subscriptionManager.getSubscription(
          subscription.id,
        );
      const finalOwnerId =
        finalSubscription?.owner_id ||
        finalSubscription?.ownerId ||
        resolvedOwnerId ||
        null;
      const finalGuildId =
        finalSubscription?.server_id ||
        finalSubscription?.serverId ||
        resolvedServerId ||
        null;
      const recipientUserIds = resolveInviteRecipientUserIds({
        ownerUserId: finalOwnerId,
        actorUserId,
      });

      if (
        recipientUserIds.length > 0 &&
        this.mainController.notificationService?.notifyBotInvitesReady
      ) {
        await this.mainController.notificationService.notifyBotInvitesReady({
          recipientUserIds,
          subscriptionId: subscription.id,
          guildId: finalGuildId,
          botIds: createdBotIds,
          actorUserId,
          source,
        });
      }

      return createdBotIds;
    } catch (error) {
      await this.rollbackProvisionedBots({
        subscriptionId: subscription.id,
        botIds: createdBotIds,
      });
      throw error;
    }
  }

  async deprovisionBots({
    subscriptionId,
    botIds,
    actorUserId = null,
    serverId = null,
    auditAction = "Bot Removed from Subscription",
  }) {
    const subscription =
      await this.mainController.subscriptionManager.getSubscription(
        subscriptionId,
      );
    if (!subscription) {
      throw new Error("Subscription not found.");
    }

    const allowedBotIds = new Set(
      (subscription.bots || []).map((bot) => bot.bot_id || bot.botId),
    );
    const targets = [...new Set((botIds || []).filter(Boolean))].filter(
      (botId) => allowedBotIds.has(botId),
    );

    if (targets.length === 0) {
      return [];
    }

    const resolvedServerId =
      serverId || subscription.server_id || subscription.serverId || null;

    for (const botId of targets) {
      await this._releaseProvisionedBot(botId);

      if (this.mainController.auditManager) {
        await this.mainController.auditManager.log({
          category: "tokens",
          action: auditAction,
          userId: actorUserId || subscription.owner_id || subscription.ownerId,
          botId,
          serverId: resolvedServerId,
          details: { subscriptionId: subscription.id },
        });
      }
    }

    return targets;
  }

  async rollbackProvisionedBots({ subscriptionId, botIds }) {
    const targets = [...new Set((botIds || []).filter(Boolean))];
    if (targets.length === 0) {
      return;
    }

    logger.warn(
      `Rolling back ${targets.length} provisioned bot(s) for ${subscriptionId}`,
      "SubscriptionBotService",
    );

    for (const botId of targets.reverse()) {
      await this._releaseProvisionedBot(botId);
    }
  }

  async _releaseProvisionedBot(botId) {
    await this.mainController.subControllerManager
      .stopBotInServer(botId)
      .catch(() => {});
    await this.mainController.tokenManager
      .releaseTokenFromBot(botId)
      .catch(() => {
        return null;
      });
    await this.mainController.subscriptionManager
      .removeBotFromSubscription(botId)
      .catch(() => {});
    await this.mainController.botProfileManager
      .deleteBotProfile(botId)
      .catch(() => {
        return null;
      });
  }

  _buildDefaultProfile(botId, profileTemplate = null) {
    return {
      name: `Music Bot ${botId.slice(-4)}`,
      activity: "DevRoots Studio",
      ...(profileTemplate || {}),
    };
  }
}

export default SubscriptionBotService;
