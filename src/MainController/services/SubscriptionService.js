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
}

export default SubscriptionService;
