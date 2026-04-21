import SQLiteService from "../../shared/database/SQLiteService.js";
import TokenRepository from "../../shared/database/repositories/TokenRepository.js";
import logger from "../../shared/utils/logger.js";
import { SUBSCRIPTION_STATUS } from "../../shared/utils/constants.js";
import { isExpired } from "../../shared/utils/helpers.js";

const BLOCKED_TOKEN_STATES = new Set(["broken", "disabled", "revoked"]);

class SubscriptionService {
  constructor(mainController) {
    this.mainController = mainController;
    this.tokenRepository = new TokenRepository();
  }

  async initialize() {
    logger.info("Initializing Subscription Service...", "SubscriptionService");
    logger.success("Subscription Service initialized", "SubscriptionService");
  }

  async assertStartable(idOrBotId) {
    const subscription =
      await this.mainController.subscriptionManager.getSubscription(idOrBotId);
    if (!subscription) {
      throw new Error("Subscription not found.");
    }

    const status = String(subscription.status || "").toLowerCase();
    if (status === SUBSCRIPTION_STATUS.CANCELLED) {
      throw new Error("Subscription is cancelled.");
    }
    if (status === SUBSCRIPTION_STATUS.SUSPENDED) {
      throw new Error("Subscription is frozen.");
    }
    if (status !== SUBSCRIPTION_STATUS.ACTIVE) {
      throw new Error(`Subscription is not startable while ${status}.`);
    }

    const cancelledAt = subscription.cancelled_at || subscription.cancelledAt;
    if (cancelledAt) {
      throw new Error("Subscription is cancelled.");
    }

    const endDate = subscription.end_date || subscription.endDate;
    if (!endDate || isExpired(endDate)) {
      throw new Error("Subscription is expired.");
    }

    if (!SQLiteService.initialized) {
      return { subscription, token: null };
    }

    const token = this.tokenRepository.findByAssignedBotId(idOrBotId);
    if (!token) {
      throw new Error("Assigned token is missing.");
    }

    const tokenStatus = String(token.status || "").toLowerCase();
    if (BLOCKED_TOKEN_STATES.has(tokenStatus) || token.is_valid === 0) {
      throw new Error(`Assigned token is ${tokenStatus || "invalid"}.`);
    }
    if (tokenStatus !== "assigned") {
      throw new Error("Assigned token is not in an assigned state.");
    }

    return { subscription, token };
  }

  async ensureStartable(idOrBotId, context = {}) {
    try {
      return await this.assertStartable(idOrBotId);
    } catch (error) {
      await this._auditBlockedStart(idOrBotId, error.message, context);
      throw error;
    }
  }

  async createManagedSubscription({
    ownerUserId,
    guildId,
    maxBots = 1,
    startsAt,
    endsAt,
    prefix = "",
    actorUserId = null,
  }) {
    if (!SQLiteService.initialized) {
      throw new Error("SQLiteService not initialized.");
    }

    const startDate = this._normalizeDateInput(startsAt, "starts_at");
    const endDate = this._normalizeDateInput(endsAt, "ends_at");
    if (endDate.getTime() <= startDate.getTime()) {
      throw new Error("ends_at must be later than starts_at.");
    }

    const normalizedMaxBots = Number(maxBots);
    if (!Number.isInteger(normalizedMaxBots) || normalizedMaxBots <= 0) {
      throw new Error("max_bots must be a positive integer.");
    }

    const subId = `sub_${Date.now()}_${ownerUserId}`;
    const legacyDuration = this._toDurationSpec(startDate, endDate);
    this.mainController.subscriptionManager.subscriptionRepository.createContainer(
      {
        id: subId,
        ownerId: ownerUserId,
        serverId: guildId,
        maxBots: normalizedMaxBots,
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
        duration: legacyDuration,
        status: SUBSCRIPTION_STATUS.ACTIVE,
        prefix,
      },
    );

    await this.mainController.auditManager?.log({
      category: "high",
      action: "Subscription Created",
      userId: actorUserId || ownerUserId,
      serverId: guildId,
      details: {
        subscriptionId: subId,
        ownerUserId,
        maxBots: normalizedMaxBots,
        startsAt: startDate.toISOString(),
        endsAt: endDate.toISOString(),
        prefix,
      },
    });

    return this.mainController.subscriptionManager.getSubscription(subId);
  }

  async deleteManagedSubscription({ subscriptionId, actorUserId = null }) {
    const subscription =
      await this.mainController.subscriptionManager.getSubscription(
        subscriptionId,
      );
    if (!subscription) {
      throw new Error("Subscription not found.");
    }

    const botIds = (subscription.bots || []).map(
      (bot) => bot.bot_id || bot.botId,
    );
    if (botIds.length > 0) {
      await this.mainController.subscriptionBotService.deprovisionBots({
        subscriptionId: subscription.id,
        botIds,
        actorUserId,
        serverId: subscription.server_id || subscription.serverId,
        auditAction: "Bot Removed from Subscription",
      });
    }

    await this.mainController.subscriptionManager.deleteSubscription(
      subscription.id,
    );
    await this.mainController.auditManager?.log({
      category: "high",
      action: "Subscription Deleted",
      userId: actorUserId,
      serverId: subscription.server_id || subscription.serverId,
      details: {
        subscriptionId: subscription.id,
        removedBots: botIds,
      },
    });
    return subscription;
  }

  async inspectSubscription(subscriptionId) {
    const subscription =
      await this.mainController.subscriptionManager.getSubscription(
        subscriptionId,
      );
    if (!subscription) {
      throw new Error("Subscription not found.");
    }

    const admins =
      this.mainController.subscriptionManager.subscriptionRepository.listAdmins(
        subscription.id,
      );
    return {
      subscription,
      admins,
    };
  }

  async extendManagedSubscription({ subscriptionId, duration }) {
    return this.mainController.subscriptionManager.extendSubscription(
      subscriptionId,
      duration,
    );
  }

  async reduceManagedSubscription({ subscriptionId, duration }) {
    return this.mainController.subscriptionManager.reduceSubscription(
      subscriptionId,
      duration,
    );
  }

  async freezeManagedSubscription({ subscriptionId }) {
    return this.mainController.subscriptionManager.freezeSubscription(
      subscriptionId,
    );
  }

  async unfreezeManagedSubscription({ subscriptionId }) {
    return this.mainController.subscriptionManager.unfreezeSubscription(
      subscriptionId,
    );
  }

  async cancelManagedSubscription({ subscriptionId }) {
    return this.mainController.subscriptionManager.cancelSubscription(
      subscriptionId,
    );
  }

  async restoreManagedSubscription({ subscriptionId, duration = null }) {
    return this.mainController.subscriptionManager.restoreSubscription(
      subscriptionId,
      duration,
    );
  }

  async setManagedMaxBots({ subscriptionId, maxBots }) {
    await this.mainController.subscriptionManager.updateSubscriptionMaxBots(
      subscriptionId,
      maxBots,
    );
    return this.mainController.subscriptionManager.getSubscription(
      subscriptionId,
    );
  }

  async transferManagedOwnership({
    subscriptionId,
    newOwnerUserId,
    actorUserId,
  }) {
    await this.mainController.subscriptionManager.transferSubscriptionOwnership(
      subscriptionId,
      newOwnerUserId,
      actorUserId,
    );
    return this.mainController.subscriptionManager.getSubscription(
      subscriptionId,
    );
  }

  async addManagedAdmin({ subscriptionId, userId, actorUserId }) {
    await this.mainController.subscriptionManager.addAdmin(
      subscriptionId,
      userId,
      actorUserId,
    );
    await this.mainController.auditManager?.log({
      category: "high",
      action: "Subscription Admin Added",
      userId: actorUserId,
      details: {
        subscriptionId,
        adminUserId: userId,
      },
    });
    return this.inspectSubscription(subscriptionId);
  }

  async removeManagedAdmin({ subscriptionId, userId, actorUserId }) {
    await this.mainController.subscriptionManager.removeAdmin(
      subscriptionId,
      userId,
    );
    await this.mainController.auditManager?.log({
      category: "high",
      action: "Subscription Admin Removed",
      userId: actorUserId,
      details: {
        subscriptionId,
        adminUserId: userId,
      },
    });
    return this.inspectSubscription(subscriptionId);
  }

  async _auditBlockedStart(idOrBotId, reason, context = {}) {
    if (!this.mainController.auditManager) return;

    await this.mainController.auditManager.log({
      category: "start_working",
      action: "Bot Start Blocked",
      userId: context.actorUserId || null,
      botId: idOrBotId,
      serverId: context.serverId || null,
      status: "failed",
      details: {
        botId: idOrBotId,
        source: context.source || "runtime_start",
        reason,
      },
    });
  }

  _normalizeDateInput(value, fieldName) {
    const parsed = new Date(value);
    if (!Number.isFinite(parsed.getTime())) {
      throw new Error(`Invalid ${fieldName}. Use an ISO-8601 timestamp.`);
    }

    return parsed;
  }

  _toDurationSpec(startDate, endDate) {
    const diffMinutes = Math.max(
      1,
      Math.round((endDate.getTime() - startDate.getTime()) / 60000),
    );

    const units = [
      ["y", 60 * 24 * 365],
      ["mo", 60 * 24 * 30],
      ["w", 60 * 24 * 7],
      ["d", 60 * 24],
      ["h", 60],
    ];

    for (const [suffix, size] of units) {
      if (diffMinutes % size === 0) {
        return `${diffMinutes / size}${suffix}`;
      }
    }

    return `${diffMinutes}m`;
  }
}

export default SubscriptionService;
