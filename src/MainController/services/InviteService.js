import { buildBotInvite } from "../../shared/utils/botInvite.js";
import logger from "../../shared/utils/logger.js";

class InviteService {
  constructor(mainController) {
    this.mainController = mainController;
  }

  async initialize() {
    logger.info("Initializing Invite Service...", "InviteService");
    logger.success("Invite Service initialized", "InviteService");
  }

  async getBotInvite(botId) {
    const normalizedBotId = String(botId || "").trim();
    if (!normalizedBotId) {
      throw new Error("botId is required.");
    }

    const subscription =
      await this.mainController.subscriptionManager.getSubscription(
        normalizedBotId,
      );
    if (!subscription) {
      throw new Error(`Subscription not found for bot ${normalizedBotId}.`);
    }

    const guildId = this._resolveGuildId(subscription);
    const botName = await this._resolveBotName(normalizedBotId);

    return {
      botId: normalizedBotId,
      botName,
      subscriptionId: subscription.id,
      guildId,
      inviteUrl: buildBotInvite({ botId: normalizedBotId, guildId }),
    };
  }

  async getSubscriptionInvites(subscriptionId) {
    const normalizedSubscriptionId = String(subscriptionId || "").trim();
    if (!normalizedSubscriptionId) {
      throw new Error("subscriptionId is required.");
    }

    const subscription =
      await this.mainController.subscriptionManager.getSubscription(
        normalizedSubscriptionId,
      );
    if (!subscription) {
      throw new Error("Subscription not found.");
    }

    const botIds = this._extractSubscriptionBotIds(subscription);
    const invites = await Promise.all(
      botIds.map((botId) => this.getBotInvite(botId)),
    );

    return invites.sort((left, right) => left.botId.localeCompare(right.botId));
  }

  _extractSubscriptionBotIds(subscription) {
    const botIds = new Set();
    const bots = Array.isArray(subscription?.bots) ? subscription.bots : [];

    for (const bot of bots) {
      const botId = bot?.bot_id || bot?.botId || bot?.id || null;
      if (botId) {
        botIds.add(String(botId));
      }
    }

    const singleBotId =
      subscription?.bot_id || subscription?.botId || subscription?.idOrBotId;
    if (singleBotId && botIds.size === 0) {
      botIds.add(String(singleBotId));
    }

    return Array.from(botIds);
  }

  _resolveGuildId(subscription) {
    const guildId =
      subscription?.server_id ||
      subscription?.serverId ||
      subscription?.guildId;
    return typeof guildId === "string" && guildId.trim() !== ""
      ? guildId.trim()
      : null;
  }

  async _resolveBotName(botId) {
    const profile =
      await this.mainController.botProfileManager?.getBotProfile(botId);
    if (profile?.name) {
      return profile.name;
    }

    try {
      const user = await this.mainController.client?.users?.fetch?.(botId);
      if (user?.username) {
        return user.username;
      }
    } catch (error) {
      logger.debug(
        `Failed to resolve bot username for ${botId}: ${error.message}`,
        "InviteService",
      );
    }

    return `Bot ${String(botId).slice(-4)}`;
  }
}

export default InviteService;
