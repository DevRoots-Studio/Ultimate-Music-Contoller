/**
 * Subscription Manager
 * Handles all subscription-related operations for the Main Controller
 */

import DatabaseService from "../../shared/database/DatabaseService.js";
import logger from "../../shared/utils/logger.js";
import {
  calculateEndDate,
  formatDuration,
  formatTimeRemaining,
  isExpired,
  parseDuration,
} from "../../shared/utils/helpers.js";
import { SUBSCRIPTION_STATUS } from "../../shared/utils/constants.js";
import moment from "moment";

export class SubscriptionManager {
  constructor(mainController) {
    this.mainController = mainController;
    this.monitoringInterval = null;
  }

  /**
   * Initialize subscription manager
   */
  async initialize() {
    logger.info("Initializing Subscription Manager...", "SubscriptionManager");

    // Start monitoring subscriptions
    await this.startMonitoring();

    logger.success("Subscription Manager initialized", "SubscriptionManager");
  }

  /**
   * Create a new subscription
   * @param {string} botId - Bot client ID
   * @param {string} serverId - Server/Guild ID
   * @param {string} ownerId - Owner Discord ID
   * @param {string} durationString - Duration (e.g., "1mo")
   * @returns {Promise<Object>} Created subscription
   */
  async createSubscription(botId, serverId, ownerId, durationString) {
    try {
      logger.debug(
        `Processing subscription for bot ${botId}`,
        "SubscriptionManager",
      );

      const startDate = new Date();
      const endDate = calculateEndDate(durationString, startDate);

      const subscriptions =
        (await DatabaseService.get("subscriptions", "list")) || [];
      const existingIndex = subscriptions.findIndex((s) => s.botId === botId);

      const subscriptionData = {
        serverId,
        ownerId,
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
        duration: durationString,
        status: SUBSCRIPTION_STATUS.ACTIVE,
        updatedAt: new Date().toISOString(),
      };

      let finalSubscription;

      if (existingIndex !== -1) {
        logger.info(
          `Updating existing subscription for bot ${botId}`,
          "SubscriptionManager",
        );
        subscriptions[existingIndex] = {
          ...subscriptions[existingIndex],
          ...subscriptionData,
        };
        finalSubscription = subscriptions[existingIndex];
        await DatabaseService.set("subscriptions", "list", subscriptions);
      } else {
        logger.info(
          `Creating new subscription for bot ${botId}`,
          "SubscriptionManager",
        );
        finalSubscription = {
          id: `sub_${Date.now()}_${botId}`,
          botId,
          ...subscriptionData,
          createdAt: new Date().toISOString(),
        };
        await DatabaseService.push("subscriptions", "list", finalSubscription);
      }

      logger.success(
        `Subscription ${
          existingIndex !== -1 ? "updated" : "created"
        } for bot ${botId} - Expires in ${formatDuration(durationString)}`,
        "SubscriptionManager",
      );

      return finalSubscription;
    } catch (error) {
      logger.error(
        `Failed to process subscription for bot ${botId}`,
        "SubscriptionManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Get subscription by bot ID
   * @param {string} botId - Bot client ID
   * @returns {Promise<Object|null>} Subscription or null
   */
  async getSubscription(botId) {
    try {
      const subscriptions =
        (await DatabaseService.get("subscriptions", "list")) || [];
      return subscriptions.find((sub) => sub.botId === botId) || null;
    } catch (error) {
      logger.error(
        `Failed to get subscription for bot ${botId}`,
        "SubscriptionManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Get all subscriptions for a server
   * @param {string} serverId - Server/Guild ID
   * @returns {Promise<Array>} Array of subscriptions
   */
  async getServerSubscriptions(serverId) {
    try {
      const subscriptions =
        (await DatabaseService.get("subscriptions", "list")) || [];
      return subscriptions.filter((sub) => sub.serverId === serverId);
    } catch (error) {
      logger.error(
        `Failed to get subscriptions for server ${serverId}`,
        "SubscriptionManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Get all subscriptions for a user
   * @param {string} ownerId - Owner Discord ID
   * @returns {Promise<Array>} Array of subscriptions
   */
  async getUserSubscriptions(ownerId) {
    try {
      const subscriptions =
        (await DatabaseService.get("subscriptions", "list")) || [];
      return subscriptions.filter((sub) => sub.ownerId === ownerId);
    } catch (error) {
      logger.error(
        `Failed to get subscriptions for user ${ownerId}`,
        "SubscriptionManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Update/extend a subscription
   * @param {string} botId - Bot client ID
   * @param {string} additionalDuration - Additional duration to add
   * @returns {Promise<Object>} Updated subscription
   */
  async extendSubscription(botId, additionalDuration) {
    try {
      logger.debug(
        `Extending subscription for bot ${botId} by ${additionalDuration}`,
        "SubscriptionManager",
      );

      const subscriptions =
        (await DatabaseService.get("subscriptions", "list")) || [];
      const index = subscriptions.findIndex((sub) => sub.botId === botId);

      if (index === -1) {
        throw new Error("Subscription not found");
      }

      const subscription = subscriptions[index];
      const currentEndDate = new Date(subscription.endDate);
      const newEndDate = calculateEndDate(additionalDuration, currentEndDate);

      subscription.endDate = newEndDate.toISOString();
      subscription.status = SUBSCRIPTION_STATUS.ACTIVE;
      subscription.updatedAt = new Date().toISOString();

      subscriptions[index] = subscription;
      await DatabaseService.set("subscriptions", "list", subscriptions);

      logger.success(
        `Subscription extended for bot ${botId} - New expiry: ${formatTimeRemaining(
          newEndDate,
        )}`,
        "SubscriptionManager",
      );

      // Notify owner about extension
      await this.mainController.notificationService.notifySubscriptionExtended(
        botId,
        subscription.ownerId,
        additionalDuration,
        subscription.endDate,
      );

      return subscription;
    } catch (error) {
      logger.error(
        `Failed to extend subscription for bot ${botId}`,
        "SubscriptionManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Check if subscription is valid
   * @param {string} botId - Bot client ID
   * @returns {Promise<Object>} { valid: boolean, reason: string, subscription: Object }
   */
  async checkSubscription(botId) {
    try {
      const subscription = await this.getSubscription(botId);

      if (!subscription) {
        return {
          valid: false,
          reason: "no_subscription",
        };
      }

      if (subscription.status === SUBSCRIPTION_STATUS.SUSPENDED) {
        return {
          valid: false,
          reason: "suspended",
          subscription,
        };
      }

      if (isExpired(subscription.endDate)) {
        return {
          valid: false,
          reason: "expired",
          subscription,
        };
      }

      return {
        valid: true,
        subscription,
      };
    } catch (error) {
      logger.error(
        `Failed to check subscription for bot ${botId}`,
        "SubscriptionManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Expire a subscription
   * @param {string} botId - Bot client ID
   * @returns {Promise<void>}
   */
  async expireSubscription(botId) {
    try {
      logger.debug(
        `Expiring subscription for bot ${botId}`,
        "SubscriptionManager",
      );

      const subscriptions =
        (await DatabaseService.get("subscriptions", "list")) || [];
      const index = subscriptions.findIndex((sub) => sub.botId === botId);

      if (index === -1) {
        logger.warn(
          `No subscription found for bot ${botId}`,
          "SubscriptionManager",
        );
        return;
      }

      subscriptions[index].status = SUBSCRIPTION_STATUS.EXPIRED;
      subscriptions[index].expiredAt = new Date().toISOString();
      subscriptions[index].updatedAt = new Date().toISOString();

      await DatabaseService.set("subscriptions", "list", subscriptions);

      logger.info(
        `Subscription expired for bot ${botId}`,
        "SubscriptionManager",
      );

      // Notify sub-controller to stop the bot
      await this.mainController.subControllerManager.stopBotInServer(botId);
    } catch (error) {
      logger.error(
        `Failed to expire subscription for bot ${botId}`,
        "SubscriptionManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Delete a subscription
   * @param {string} botId - Bot client ID
   * @returns {Promise<void>}
   */
  async deleteSubscription(botId) {
    try {
      const subscriptions =
        (await DatabaseService.get("subscriptions", "list")) || [];
      const subscription = subscriptions.find((sub) => sub.botId === botId);
      const filtered = subscriptions.filter((sub) => sub.botId !== botId);

      await DatabaseService.set("subscriptions", "list", filtered);

      logger.info(
        `Subscription deleted for bot ${botId}`,
        "SubscriptionManager",
      );

      // Notify owner about bot removal
      if (subscription) {
        await this.mainController.notificationService.notifyBotRemoved(
          botId,
          subscription.ownerId,
        );
      }
    } catch (error) {
      logger.error(
        `Failed to delete subscription for bot ${botId}`,
        "SubscriptionManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Get subscriptions expiring within X days
   * @param {number} days - Days until expiry
   * @returns {Promise<Array>} Expiring subscriptions
   */
  async getExpiringSubscriptions(days = 7) {
    try {
      const subscriptions =
        (await DatabaseService.get("subscriptions", "list")) || [];
      const now = moment();
      const warningDate = moment().add(days, "days");

      return subscriptions.filter((sub) => {
        if (sub.status !== SUBSCRIPTION_STATUS.ACTIVE) return false;

        const endDate = moment(sub.endDate);
        return endDate.isBetween(now, warningDate);
      });
    } catch (error) {
      logger.error(
        "Failed to get expiring subscriptions",
        "SubscriptionManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Get all expired subscriptions
   * @returns {Promise<Array>} Expired subscriptions
   */
  async getExpiredSubscriptions() {
    try {
      const subscriptions =
        (await DatabaseService.get("subscriptions", "list")) || [];

      return subscriptions.filter((sub) => {
        if (sub.status === SUBSCRIPTION_STATUS.EXPIRED) return true;
        return isExpired(sub.endDate);
      });
    } catch (error) {
      logger.error(
        "Failed to get expired subscriptions",
        "SubscriptionManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Get all active subscriptions
   * @returns {Promise<Array>} Active subscriptions
   */
  async getActiveSubscriptions() {
    try {
      const subscriptions =
        (await DatabaseService.get("subscriptions", "list")) || [];
      return subscriptions.filter(
        (sub) =>
          sub.status === SUBSCRIPTION_STATUS.ACTIVE && !isExpired(sub.endDate),
      );
    } catch (error) {
      logger.error(
        "Failed to get active subscriptions",
        "SubscriptionManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Start monitoring subscriptions
   */
  async startMonitoring() {
    const checkInterval = 60 * 60 * 1000; // 1 hour

    logger.debug("Starting subscription monitoring", "SubscriptionManager");

    this.monitoringInterval = setInterval(async () => {
      try {
        await this._checkExpiredSubscriptions();
        await this._sendExpirationWarnings();
      } catch (error) {
        logger.error(
          "Error during subscription monitoring",
          "SubscriptionManager",
          error,
        );
      }
    }, checkInterval);

    // Run initial check
    await this._checkExpiredSubscriptions();
  }

  /**
   * Check for and handle expired subscriptions
   * @private
   */
  async _checkExpiredSubscriptions() {
    try {
      const expired = await this.getExpiredSubscriptions();

      for (const subscription of expired) {
        if (subscription.status !== SUBSCRIPTION_STATUS.EXPIRED) {
          logger.warn(
            `Subscription expired: Bot ${subscription.botId}`,
            "SubscriptionManager",
          );
          await this.expireSubscription(subscription.botId);

          // Send notification
          await this.mainController.notificationService.notifySubscriptionExpired(
            subscription.botId,
            subscription.ownerId,
          );
        }
      }
    } catch (error) {
      logger.error(
        "Failed to check expired subscriptions",
        "SubscriptionManager",
        error,
      );
    }
  }

  /**
   * Send expiration warnings for subscriptions expiring soon
   * @private
   */
  async _sendExpirationWarnings() {
    try {
      const expiring = await this.getExpiringSubscriptions(7);

      for (const subscription of expiring) {
        const timeLeft = formatTimeRemaining(subscription.endDate);

        logger.info(
          `Subscription expiring soon: Bot ${subscription.botId} (${timeLeft})`,
          "SubscriptionManager",
        );

        // Send notification
        await this.mainController.notificationService.notifySubscriptionExpiring(
          subscription.botId,
          subscription.ownerId,
          timeLeft,
        );
      }
    } catch (error) {
      logger.error(
        "Failed to send expiration warnings",
        "SubscriptionManager",
        error,
      );
    }
  }

  /**
   * Stop monitoring
   */
  stopMonitoring() {
    if (this.monitoringInterval) {
      clearInterval(this.monitoringInterval);
      this.monitoringInterval = null;
      logger.info("Subscription monitoring stopped", "SubscriptionManager");
    }
  }

  /**
   * Shutdown the manager
   */
  async shutdown() {
    this.stopMonitoring();
    logger.info(
      "Subscription Manager shutdown complete",
      "SubscriptionManager",
    );
  }
}

export default SubscriptionManager;
