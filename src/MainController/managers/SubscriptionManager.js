/**
 * Subscription Manager
 * Handles all subscription-related operations for the Main Controller
 * Updated for Multi-Bot Subscription System and SQLite
 */

import DatabaseService from "../../shared/database/DatabaseService.js";
import SQLiteService from "../../shared/database/SQLiteService.js";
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
   * Normalize subscription row from SQL (snake_case) to canonical shape with camelCase aliases.
   * Mutates the object so the rest of the app can rely on serverId, ownerId, endDate, etc.
   * @private
   * @param {Object} sub - Subscription row (may have sub.bots array)
   */
  _normalizeSubscription(sub) {
    if (!sub) return;
    if (sub.server_id !== undefined) sub.serverId = sub.server_id;
    if (sub.owner_id !== undefined) sub.ownerId = sub.owner_id;
    if (sub.end_date !== undefined) sub.endDate = sub.end_date;
    if (sub.start_date !== undefined) sub.startDate = sub.start_date;
    if (sub.max_bots !== undefined) sub.maxBots = sub.max_bots;
    if (Array.isArray(sub.bots)) {
      for (const bot of sub.bots) {
        if (bot.bot_id !== undefined) bot.botId = bot.bot_id;
      }
    }
  }

  /**
   * Create a new subscription container
   * @param {string} ownerId - Owner Discord ID
   * @param {string} serverId - Server/Guild ID
   * @param {string} durationString - Duration (e.g., "1mo")
   * @param {number} maxBots - Maximum bots allowed
   * @returns {Promise<Object>} Created subscription
   */
  async createSubscriptionContainer(
    ownerId,
    serverId,
    durationString,
    maxBots = 1,
    prefix = "",
  ) {
    if (!SQLiteService.initialized) {
      throw new Error("SQLiteService not initialized.");
    }

    try {
      const startDate = new Date();
      const endDate = calculateEndDate(durationString, startDate);
      const subId = `sub_${Date.now()}_${ownerId}`;

      SQLiteService.run(
        `INSERT INTO subscriptions (id, owner_id, server_id, max_bots, start_date, end_date, duration, status, prefix, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`,
        [
          subId,
          ownerId,
          serverId,
          maxBots,
          startDate.toISOString(),
          endDate.toISOString(),
          durationString,
          SUBSCRIPTION_STATUS.ACTIVE,
          prefix,
        ],
      );

      logger.success(
        `Subscription container created: ${subId} for owner ${ownerId}`,
        "SubscriptionManager",
      );

      // Audit Log
      await this.mainController.auditManager.log({
        category: "high",
        action: "Subscription Container Created",
        userId: ownerId,
        serverId: serverId,
        details: { subId, maxBots, duration: durationString },
      });

      await this.mainController.auditManager.log({
        category: "uses",
        action: "New Subscription Use",
        userId: ownerId,
        details: { subId, duration: durationString },
      });

      return this.getSubscription(subId);
    } catch (error) {
      logger.error(
        "Failed to create subscription container",
        "SubscriptionManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Delete a subscription container
   * @param {string} subId
   */
  async deleteSubscriptionContainer(subId) {
    try {
      if (SQLiteService.initialized) {
        SQLiteService.run("DELETE FROM subscriptions WHERE id = ?", [subId]);
        SQLiteService.run("DELETE FROM bots WHERE subscription_id = ?", [
          subId,
        ]);
      }

      const subscriptions =
        (await DatabaseService.get("subscriptions", "list")) || [];
      const filtered = subscriptions.filter((s) => s.id !== subId);
      await DatabaseService.set("subscriptions", "list", filtered);

      logger.success(
        `Subscription container deleted: ${subId}`,
        "SubscriptionManager",
      );
    } catch (error) {
      logger.error(
        `Failed to delete subscription ${subId}`,
        "SubscriptionManager",
        error,
      );
    }
  }

  /**
   * Legacy method: Create or update subscription (linked to 1:1 bot)
   * This is kept for backward compatibility and internal use during Phase 3
   */
  async createSubscription(botId, serverId, ownerId, durationString) {
    try {
      // Use SQLite if possible
      if (SQLiteService.initialized) {
        // Create a new container for this bot
        const sub = await this.createSubscriptionContainer(
          ownerId,
          serverId,
          durationString,
          1,
        );
        await this.addBotToSubscription(sub.id, botId);
        return sub;
      }

      // Fallback to JSON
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
        subscriptions[existingIndex] = {
          ...subscriptions[existingIndex],
          ...subscriptionData,
        };
        finalSubscription = subscriptions[existingIndex];
        await DatabaseService.set("subscriptions", "list", subscriptions);
      } else {
        finalSubscription = {
          id: `sub_${Date.now()}_${botId}`,
          botId,
          ...subscriptionData,
          createdAt: new Date().toISOString(),
        };
        await DatabaseService.push("subscriptions", "list", finalSubscription);
      }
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
   * Get subscription by ID or Bot ID
   * @param {string} idOrBotId
   * @returns {Promise<Object|null>} Subscription or null
   */
  async getSubscription(idOrBotId) {
    try {
      if (SQLiteService.initialized) {
        // Try getting by subscription ID
        let sub = SQLiteService.get(
          "SELECT * FROM subscriptions WHERE id = ?",
          [idOrBotId],
        );

        // If not found, try getting by bot association
        if (!sub) {
          sub = SQLiteService.get(
            `SELECT s.* FROM subscriptions s
             JOIN bots b ON b.subscription_id = s.id
             WHERE b.bot_id = ?`,
            [idOrBotId],
          );
        }

        if (sub) {
          // Attach bots list
          sub.bots = SQLiteService.all(
            "SELECT * FROM bots WHERE subscription_id = ?",
            [sub.id],
          );
          this._normalizeSubscription(sub);
          return sub;
        }
      }

      // Fallback to JSON
      const subscriptions =
        (await DatabaseService.get("subscriptions", "list")) || [];
      return (
        subscriptions.find(
          (sub) => sub.id === idOrBotId || sub.botId === idOrBotId,
        ) || null
      );
    } catch (error) {
      logger.error(
        `Failed to get subscription for ${idOrBotId}`,
        "SubscriptionManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Check if a user is the subscription owner or a listed admin
   * @param {string} subscriptionId
   * @param {string} userId - Discord user ID
   * @returns {Promise<boolean>}
   */
  async isOwnerOrAdmin(subscriptionId, userId) {
    const sub = await this.getSubscription(subscriptionId);
    if (!sub) return false;
    if ((sub.owner_id || sub.ownerId) === userId) return true;
    if (!SQLiteService.initialized) return false;
    const admin = SQLiteService.get(
      "SELECT 1 FROM subscription_admins WHERE subscription_id = ? AND user_id = ?",
      [sub.id, userId],
    );
    return !!admin;
  }

  /**
   * Add an admin to a subscription (owner-only operation; caller must enforce)
   * @param {string} subscriptionId
   * @param {string} userId - Discord user ID to add as admin
   * @param {string} addedBy - Discord user ID of who added them
   */
  async addAdmin(subscriptionId, userId, addedBy) {
    if (!SQLiteService.initialized) throw new Error("SQLite not initialized.");
    const sub = await this.getSubscription(subscriptionId);
    if (!sub) throw new Error("Subscription not found.");
    if ((sub.owner_id || sub.ownerId) === userId)
      throw new Error("Owner is already the subscription owner.");
    SQLiteService.run(
      "INSERT OR REPLACE INTO subscription_admins (subscription_id, user_id, added_at, added_by) VALUES (?, ?, datetime('now'), ?)",
      [subscriptionId, userId, addedBy],
    );
    logger.info(
      `Admin ${userId} added to subscription ${subscriptionId} by ${addedBy}`,
      "SubscriptionManager",
    );
  }

  /**
   * Remove an admin from a subscription (owner-only operation; caller must enforce)
   * @param {string} subscriptionId
   * @param {string} userId - Discord user ID to remove
   */
  async removeAdmin(subscriptionId, userId) {
    if (!SQLiteService.initialized) throw new Error("SQLite not initialized.");
    SQLiteService.run(
      "DELETE FROM subscription_admins WHERE subscription_id = ? AND user_id = ?",
      [subscriptionId, userId],
    );
    logger.info(
      `Admin ${userId} removed from subscription ${subscriptionId}`,
      "SubscriptionManager",
    );
  }

  /**
   * Build a unified runtime config object for a bot (subscription + bot + profile + global flags).
   * Use in debugging, logging, and future API responses.
   * @param {string} botId
   * @returns {Promise<Object|null>} { subscription, bot, profile, ramadanModeEnabled } or null
   */
  async getRuntimeConfig(botId) {
    const sub = await this.getSubscription(botId);
    if (!sub) return null;
    const botRow =
      (sub.bots || []).find((b) => (b.bot_id || b.botId) === botId) || null;
    const profile =
      (await this.mainController.botProfileManager?.getBotProfile(botId)) ||
      null;
    const ramadanModeEnabled = await this._getRamadanModeEnabled();
    return {
      subscription: {
        id: sub.id,
        owner_id: sub.owner_id || sub.ownerId,
        server_id: sub.server_id || sub.serverId,
        status: sub.status,
        prefix: sub.prefix,
      },
      bot: {
        server_id: botRow?.server_id || sub.server_id || sub.serverId,
      },
      profile: profile
        ? {
            name: profile.name,
            avatarUrl: profile.avatarUrl,
            permChannelId: profile.permChannelId,
            tempChannelId: profile.tempChannelId,
            controlPanelImageUrl: profile.controlPanelImageUrl,
          }
        : null,
      ramadanModeEnabled,
    };
  }

  /**
   * Get all subscriptions for a server
   * @param {string} serverId - Server/Guild ID
   * @returns {Promise<Array>} Array of subscriptions
   */
  async getServerSubscriptions(serverId) {
    try {
      if (SQLiteService.initialized) {
        const subs = SQLiteService.all(
          `SELECT DISTINCT s.* FROM subscriptions s
           LEFT JOIN bots b ON b.subscription_id = s.id
           WHERE s.server_id = ? OR b.server_id = ?`,
          [serverId, serverId],
        );
        for (const sub of subs) {
          sub.bots = SQLiteService.all(
            "SELECT * FROM bots WHERE subscription_id = ?",
            [sub.id],
          );
          this._normalizeSubscription(sub);
        }
        return subs;
      }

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
   * Add a bot to a subscription container
   * @param {string} subscriptionId
   * @param {string} botId
   * @param {string} [serverId]
   */
  async addBotToSubscription(subscriptionId, botId, serverId = null) {
    if (!SQLiteService.initialized) throw new Error("SQLite not initialized.");

    try {
      // Check if sub exists
      const sub = await this.getSubscription(subscriptionId);
      if (!sub) throw new Error("Subscription container not found.");

      // Check limits
      if (sub.bots && sub.bots.length >= sub.max_bots) {
        throw new Error(
          `Maximum bot limit (${sub.max_bots}) reached for this subscription.`,
        );
      }

      // Check if bot already has a sub
      const existingSub = await this.getSubscription(botId);
      if (existingSub && existingSub.id !== subscriptionId) {
        throw new Error(
          `Bot ${botId} is already associated with another subscription.`,
        );
      }

      SQLiteService.run(
        `INSERT INTO bots (bot_id, subscription_id, server_id, created_at, updated_at)
         VALUES (?, ?, ?, datetime('now'), datetime('now'))
         ON CONFLICT(bot_id) DO UPDATE SET 
           subscription_id = excluded.subscription_id, 
           server_id = COALESCE(excluded.server_id, bots.server_id),
           updated_at = datetime('now')`,
        [botId, subscriptionId, serverId],
      );

      logger.success(
        `Bot ${botId} added to subscription ${subscriptionId}`,
        "SubscriptionManager",
      );
    } catch (error) {
      logger.error(
        `Failed to add bot to subscription`,
        "SubscriptionManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Check if subscription is valid
   * @param {string} idOrBotId - Subscription ID or Bot client ID
   * @returns {Promise<Object>} { valid: boolean, reason: string, subscription: Object }
   */
  async checkSubscription(idOrBotId) {
    try {
      const subscription = await this.getSubscription(idOrBotId);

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

      if (subscription.status === SUBSCRIPTION_STATUS.CANCELLED) {
        return {
          valid: false,
          reason: "cancelled",
          subscription,
        };
      }

      const endDate = subscription.end_date || subscription.endDate;
      if (isExpired(endDate)) {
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
        `Failed to check subscription for ${idOrBotId}`,
        "SubscriptionManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Delete a subscription
   * @param {string} idOrBotId - Subscription ID or Bot client ID
   * @returns {Promise<void>}
   */
  async deleteSubscription(idOrBotId) {
    try {
      const sub = await this.getSubscription(idOrBotId);
      if (!sub) return;

      if (SQLiteService.initialized) {
        SQLiteService.run("DELETE FROM bots WHERE subscription_id = ?", [
          sub.id,
        ]);
        SQLiteService.run("DELETE FROM subscriptions WHERE id = ?", [sub.id]);
      }

      // JSON Fallback
      const subscriptions =
        (await DatabaseService.get("subscriptions", "list")) || [];
      const filtered = subscriptions.filter(
        (s) => s.id !== sub.id && s.botId !== sub.botId,
      );
      await DatabaseService.set("subscriptions", "list", filtered);

      logger.info(`Subscription deleted: ${sub.id}`, "SubscriptionManager");

      // Notify owner about bot removal
      const bots = sub.bots || (sub.botId ? [{ bot_id: sub.botId }] : []);
      for (const bot of bots) {
        await this.mainController.notificationService.notifyBotRemoved(
          bot.bot_id || bot.botId,
          sub.owner_id || sub.ownerId,
        );
      }
    } catch (error) {
      logger.error(
        `Failed to delete subscription for ${idOrBotId}`,
        "SubscriptionManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Remove a bot from a subscription
   * @param {string} botId
   */
  async removeBotFromSubscription(botId) {
    if (!SQLiteService.initialized) return;

    try {
      SQLiteService.run("DELETE FROM bots WHERE bot_id = ?", [botId]);
      logger.info(
        `Bot ${botId} removed from subscription association`,
        "SubscriptionManager",
      );
    } catch (error) {
      logger.error(
        `Failed to remove bot from subscription`,
        "SubscriptionManager",
        error,
      );
    }
  }

  /**
   * Get all subscriptions for a user
   * @param {string} ownerId
   */
  async getUserSubscriptions(ownerId) {
    try {
      if (SQLiteService.initialized) {
        const subs = SQLiteService.all(
          `SELECT DISTINCT s.* FROM subscriptions s
           LEFT JOIN subscription_admins a ON a.subscription_id = s.id AND a.user_id = ?
           WHERE s.owner_id = ? OR (a.subscription_id IS NOT NULL AND a.user_id = ?)`,
          [ownerId, ownerId, ownerId],
        );
        for (const sub of subs) {
          sub.bots = SQLiteService.all(
            "SELECT * FROM bots WHERE subscription_id = ?",
            [sub.id],
          );
          this._normalizeSubscription(sub);
        }
        return subs;
      }

      const subscriptions =
        (await DatabaseService.get("subscriptions", "list")) || [];
      return subscriptions.filter((sub) => sub.ownerId === ownerId);
    } catch (error) {
      throw error;
    }
  }

  /**
   * Extend a subscription
   */
  async extendSubscription(idOrBotId, additionalDuration) {
    try {
      const sub = await this.getSubscription(idOrBotId);
      if (!sub) throw new Error("Subscription not found");

      const currentEndDate = new Date(sub.end_date || sub.endDate);
      const newEndDate = calculateEndDate(additionalDuration, currentEndDate);

      if (SQLiteService.initialized && sub.id.startsWith("sub_")) {
        SQLiteService.run(
          "UPDATE subscriptions SET end_date = ?, status = ?, updated_at = datetime('now') WHERE id = ?",
          [newEndDate.toISOString(), SUBSCRIPTION_STATUS.ACTIVE, sub.id],
        );
      }

      // For JSON compatibility
      const subscriptions =
        (await DatabaseService.get("subscriptions", "list")) || [];
      const index = subscriptions.findIndex(
        (s) => s.id === sub.id || s.botId === sub.botId,
      );
      if (index !== -1) {
        subscriptions[index].endDate = newEndDate.toISOString();
        subscriptions[index].status = SUBSCRIPTION_STATUS.ACTIVE;
        await DatabaseService.set("subscriptions", "list", subscriptions);
      }

      logger.success(
        `Subscription extended: ${sub.id} - New expiry: ${newEndDate.toISOString()}`,
        "SubscriptionManager",
      );
      return this.getSubscription(sub.id);
    } catch (error) {
      logger.error(
        "Failed to extend subscription",
        "SubscriptionManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Update subscription prefix
   * @param {string} subscriptionId
   * @param {string} prefix
   */
  async updateSubscriptionPrefix(subscriptionId, prefix) {
    if (!SQLiteService.initialized) return;

    try {
      SQLiteService.run(
        "UPDATE subscriptions SET prefix = ?, updated_at = datetime('now') WHERE id = ?",
        [prefix, subscriptionId],
      );

      // JSON Compatibility
      const subscriptions =
        (await DatabaseService.get("subscriptions", "list")) || [];
      const index = subscriptions.findIndex((s) => s.id === subscriptionId);
      if (index !== -1) {
        subscriptions[index].prefix = prefix;
        await DatabaseService.set("subscriptions", "list", subscriptions);
      }

      logger.success(
        `Prefix updated for subscription ${subscriptionId}: ${prefix}`,
        "SubscriptionManager",
      );

      // Notify all active bots in this subscription to refresh their config
      const bots = SQLiteService.all(
        "SELECT bot_id FROM bots WHERE subscription_id = ?",
        [subscriptionId],
      );
      for (const bot of bots) {
        const musicBot =
          this.mainController.subControllerManager.localSubController?.botManager.getBot(
            bot.bot_id,
          );
        if (musicBot) {
          musicBot.config.subscription.prefix = prefix;
          logger.debug(
            `Live-updated prefix for bot ${bot.bot_id}`,
            "SubscriptionManager",
          );
        }
      }
    } catch (error) {
      logger.error(
        "Failed to update subscription prefix",
        "SubscriptionManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Get all active bots across all subscriptions
   * @returns {Promise<Array>} List of bot objects { botId, subscriptionId, ... }
   */
  async getActiveBots() {
    try {
      let list;
      if (SQLiteService.initialized) {
        list = SQLiteService.all(
          `SELECT b.bot_id as botId, b.subscription_id as subscriptionId, COALESCE(b.server_id, s.server_id) as serverId, s.end_date as endDate, s.prefix as prefix, s.owner_id as ownerId
           FROM bots b
           JOIN subscriptions s ON b.subscription_id = s.id
           WHERE s.status = ? AND s.end_date > datetime('now')`,
          [SUBSCRIPTION_STATUS.ACTIVE],
        );
      } else {
        const subscriptions =
          (await DatabaseService.get("subscriptions", "list")) || [];
        list = subscriptions
          .filter(
            (s) =>
              s.status === SUBSCRIPTION_STATUS.ACTIVE && !isExpired(s.endDate),
          )
          .map((s) => ({
            botId: s.botId,
            subscriptionId: s.id,
            serverId: s.serverId,
            endDate: s.endDate,
            prefix: s.prefix,
            ownerId: s.ownerId,
          }));
      }

      const ramadanEnabled = await this._getRamadanModeEnabled();
      return list.map((bot) => ({
        ...bot,
        ramadanModeEnabled: ramadanEnabled,
      }));
    } catch (error) {
      logger.error("Failed to get active bots", "SubscriptionManager", error);
      return [];
    }
  }

  /**
   * Get global Ramadan mode flag (affects all music bots when enabled).
   * Public so BotManager can inject it when starting bots from any code path.
   * @returns {Promise<boolean>}
   */
  async getRamadanModeEnabled() {
    return this._getRamadanModeEnabled();
  }

  /**
   * @private
   */
  async _getRamadanModeEnabled() {
    if (SQLiteService.initialized) {
      const val = SQLiteService.getConfig("ramadan_mode_enabled");
      return val === "true";
    }
    try {
      const Config = (await import("../../config/config.js")).default;
      return Config.FEATURES?.RAMADAN_MODE_ENABLED === true;
    } catch {
      return false;
    }
  }

  /**
   * Get all active subscriptions
   */
  async getActiveSubscriptions() {
    try {
      if (SQLiteService.initialized) {
        return SQLiteService.all(
          "SELECT * FROM subscriptions WHERE status = ? AND end_date > datetime('now')",
          [SUBSCRIPTION_STATUS.ACTIVE],
        );
      }
      const subscriptions =
        (await DatabaseService.get("subscriptions", "list")) || [];
      return subscriptions.filter(
        (s) => s.status === SUBSCRIPTION_STATUS.ACTIVE && !isExpired(s.endDate),
      );
    } catch (error) {
      return [];
    }
  }

  /**
   * Get subscriptions expiring within X days
   * @param {number} days - Days until expiry
   * @returns {Promise<Array>} Expiring subscriptions
   */
  async getExpiringSubscriptions(days = 7) {
    try {
      if (SQLiteService.initialized) {
        return SQLiteService.all(
          `SELECT * FROM subscriptions 
           WHERE status = ? 
           AND end_date BETWEEN datetime('now') AND datetime('now', '+' || ? || ' days')`,
          [SUBSCRIPTION_STATUS.ACTIVE, days],
        );
      }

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
   */
  async getExpiredSubscriptions() {
    try {
      if (SQLiteService.initialized) {
        return SQLiteService.all(
          "SELECT * FROM subscriptions WHERE status = ? OR end_date <= datetime('now')",
          [SUBSCRIPTION_STATUS.EXPIRED],
        );
      }
      const subscriptions =
        (await DatabaseService.get("subscriptions", "list")) || [];
      return subscriptions.filter(
        (s) => s.status === SUBSCRIPTION_STATUS.EXPIRED || isExpired(s.endDate),
      );
    } catch (error) {
      return [];
    }
  }

  /**
   * Expire a subscription
   */
  async expireSubscription(idOrBotId) {
    try {
      const sub = await this.getSubscription(idOrBotId);
      if (!sub) return;

      if (SQLiteService.initialized) {
        SQLiteService.run(
          "UPDATE subscriptions SET status = ?, updated_at = datetime('now') WHERE id = ?",
          [SUBSCRIPTION_STATUS.EXPIRED, sub.id],
        );
      }

      // JSON
      const subscriptions =
        (await DatabaseService.get("subscriptions", "list")) || [];
      const index = subscriptions.findIndex((s) => s.id === sub.id);
      if (index !== -1) {
        subscriptions[index].status = SUBSCRIPTION_STATUS.EXPIRED;
        await DatabaseService.set("subscriptions", "list", subscriptions);
      }

      // Stop all bots in this subscription
      const bots = sub.bots || (sub.botId ? [{ bot_id: sub.botId }] : []);
      for (const bot of bots) {
        await this.mainController.subControllerManager.stopBotInServer(
          bot.bot_id || bot.botId,
        );
      }

      logger.info(`Subscription ${sub.id} expired`, "SubscriptionManager");
    } catch (error) {
      logger.error(
        "Failed to expire subscription",
        "SubscriptionManager",
        error,
      );
    }
  }

  /**
   * Freeze a subscription (usable once). Pauses time and stops all bots.
   * @param {string} idOrBotId
   */
  async freezeSubscription(idOrBotId) {
    try {
      const sub = await this.getSubscription(idOrBotId);
      if (!sub) throw new Error("Subscription not found");

      // Only active subscriptions can be frozen, and only once
      if (sub.status !== SUBSCRIPTION_STATUS.ACTIVE) {
        throw new Error("Only active subscriptions can be frozen.");
      }
      if (sub.freeze_used === 1 || sub.freezeUsed === 1) {
        throw new Error("Freeze has already been used for this subscription.");
      }

      const nowIso = new Date().toISOString();

      if (SQLiteService.initialized) {
        SQLiteService.run(
          `UPDATE subscriptions 
           SET status = ?, freeze_started_at = ?, updated_at = datetime('now') 
           WHERE id = ?`,
          [SUBSCRIPTION_STATUS.SUSPENDED, nowIso, sub.id],
        );
      }

      // JSON fallback
      const jsonSubs =
        (await DatabaseService.get("subscriptions", "list")) || [];
      const jsonIndex = jsonSubs.findIndex(
        (s) => s.id === sub.id || s.botId === sub.botId,
      );
      if (jsonIndex !== -1) {
        jsonSubs[jsonIndex].status = SUBSCRIPTION_STATUS.SUSPENDED;
        jsonSubs[jsonIndex].freezeStartedAt = nowIso;
        // Do not set freezeUsed here: it stays 0 until unfreeze sets it to 1 (one-time freeze).
        await DatabaseService.set("subscriptions", "list", jsonSubs);
      }

      // Stop all bots in this subscription
      const bots = sub.bots || (sub.botId ? [{ bot_id: sub.botId }] : []);
      for (const bot of bots) {
        const botId = bot.bot_id || bot.botId;
        await this.mainController.subControllerManager.stopBotInServer(botId);
      }

      logger.info(`Subscription ${sub.id} frozen`, "SubscriptionManager");

      // Notify owner (use first bot as visual anchor)
      const botIdForNotification = sub.bots?.[0]?.bot_id || sub.botId;
      if (botIdForNotification && this.mainController.notificationService) {
        await this.mainController.notificationService
          .notifySubscriptionFrozen(
            botIdForNotification,
            sub.owner_id || sub.ownerId,
          )
          .catch(() => {});
      }

      await this.mainController.auditManager.log({
        category: "high",
        action: "Subscription Frozen",
        userId: sub.owner_id || sub.ownerId,
        serverId: sub.server_id || sub.serverId,
        details: { subscriptionId: sub.id },
      });
    } catch (error) {
      logger.error(
        "Failed to freeze subscription",
        "SubscriptionManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Unfreeze a subscription, resuming time and restarting bots.
   * @param {string} idOrBotId
   */
  async unfreezeSubscription(idOrBotId) {
    try {
      const sub = await this.getSubscription(idOrBotId);
      if (!sub) throw new Error("Subscription not found");

      const freezeStarted =
        sub.freeze_started_at || sub.freezeStartedAt || null;
      if (!freezeStarted) {
        throw new Error("Subscription is not currently frozen.");
      }

      // Only allow unfreeze from suspended status
      if (sub.status !== SUBSCRIPTION_STATUS.SUSPENDED) {
        throw new Error("Subscription is not in a frozen state.");
      }

      // Calculate how long the subscription has been frozen
      const freezeStartDate = new Date(freezeStarted);
      const now = new Date();
      const freezeDurationMs = Math.max(
        0,
        now.getTime() - freezeStartDate.getTime(),
      );

      const currentEnd = new Date(sub.end_date || sub.endDate);
      const newEnd = new Date(currentEnd.getTime() + freezeDurationMs);

      if (SQLiteService.initialized) {
        SQLiteService.run(
          `UPDATE subscriptions 
           SET end_date = ?, status = ?, freeze_used = 1, freeze_started_at = NULL, updated_at = datetime('now')
           WHERE id = ?`,
          [newEnd.toISOString(), SUBSCRIPTION_STATUS.ACTIVE, sub.id],
        );
      }

      // JSON fallback
      const jsonSubs =
        (await DatabaseService.get("subscriptions", "list")) || [];
      const jsonIndex = jsonSubs.findIndex(
        (s) => s.id === sub.id || s.botId === sub.botId,
      );
      if (jsonIndex !== -1) {
        jsonSubs[jsonIndex].endDate = newEnd.toISOString();
        jsonSubs[jsonIndex].status = SUBSCRIPTION_STATUS.ACTIVE;
        jsonSubs[jsonIndex].freezeUsed = 1;
        jsonSubs[jsonIndex].freezeStartedAt = null;
        await DatabaseService.set("subscriptions", "list", jsonSubs);
      }

      // Restart bots in this subscription
      const bots = sub.bots || (sub.botId ? [{ bot_id: sub.botId }] : []);
      for (const bot of bots) {
        const botId = bot.bot_id || bot.botId;
        const serverId =
          bot.server_id || bot.serverId || sub.server_id || sub.serverId;
        await this.mainController.subControllerManager.startBotInServer(
          botId,
          serverId,
          sub,
        );
      }

      logger.info(`Subscription ${sub.id} unfrozen`, "SubscriptionManager");

      const botIdForNotification = sub.bots?.[0]?.bot_id || sub.botId;
      if (botIdForNotification && this.mainController.notificationService) {
        await this.mainController.notificationService
          .notifySubscriptionUnfrozen(
            botIdForNotification,
            sub.owner_id || sub.ownerId,
            newEnd.toISOString(),
          )
          .catch(() => {});
      }

      await this.mainController.auditManager.log({
        category: "high",
        action: "Subscription Unfrozen",
        userId: sub.owner_id || sub.ownerId,
        serverId: sub.server_id || sub.serverId,
        details: { subscriptionId: sub.id, newEndDate: newEnd.toISOString() },
      });
    } catch (error) {
      logger.error(
        "Failed to unfreeze subscription",
        "SubscriptionManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Soft-cancel a subscription (keeps history, stops bots).
   * @param {string} idOrBotId
   */
  async cancelSubscription(idOrBotId) {
    try {
      const sub = await this.getSubscription(idOrBotId);
      if (!sub) return;

      const nowIso = new Date().toISOString();

      if (SQLiteService.initialized) {
        SQLiteService.run(
          `UPDATE subscriptions 
           SET status = ?, cancelled_at = ?, updated_at = datetime('now')
           WHERE id = ?`,
          [SUBSCRIPTION_STATUS.CANCELLED, nowIso, sub.id],
        );
      }

      // JSON fallback
      const jsonSubs =
        (await DatabaseService.get("subscriptions", "list")) || [];
      const jsonIndex = jsonSubs.findIndex(
        (s) => s.id === sub.id || s.botId === sub.botId,
      );
      if (jsonIndex !== -1) {
        jsonSubs[jsonIndex].status = SUBSCRIPTION_STATUS.CANCELLED;
        jsonSubs[jsonIndex].cancelledAt = nowIso;
        await DatabaseService.set("subscriptions", "list", jsonSubs);
      }

      // Stop all bots in this subscription
      const bots = sub.bots || (sub.botId ? [{ bot_id: sub.botId }] : []);
      for (const bot of bots) {
        await this.mainController.subControllerManager.stopBotInServer(
          bot.bot_id || bot.botId,
        );
      }

      logger.info(`Subscription ${sub.id} cancelled`, "SubscriptionManager");

      const botIdForNotification = sub.bots?.[0]?.bot_id || sub.botId;
      if (botIdForNotification && this.mainController.notificationService) {
        await this.mainController.notificationService
          .notifySubscriptionCancelled(
            botIdForNotification,
            sub.owner_id || sub.ownerId,
          )
          .catch(() => {});
      }

      await this.mainController.auditManager.log({
        category: "high",
        action: "Subscription Cancelled",
        userId: sub.owner_id || sub.ownerId,
        serverId: sub.server_id || sub.serverId,
        details: { subscriptionId: sub.id },
      });
    } catch (error) {
      logger.error(
        "Failed to cancel subscription",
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
    this.monitoringInterval = setInterval(async () => {
      await this._checkExpiredSubscriptions();
      await this._sendExpirationWarnings();
    }, checkInterval);

    // Initial check
    await this._checkExpiredSubscriptions();
    await this._sendExpirationWarnings();
  }

  /**
   * Send expiration warnings for subscriptions expiring soon
   * @private
   */
  async _sendExpirationWarnings() {
    try {
      const expiring = await this.getExpiringSubscriptions(7);

      for (const sub of expiring) {
        const endDate = sub.end_date || sub.endDate;
        const timeLeft = formatTimeRemaining(endDate);

        logger.info(
          `Subscription expiring soon: ${sub.id} (${timeLeft})`,
          "SubscriptionManager",
        );

        // Notify for each bot in subscription
        const bots = sub.bots || (sub.botId ? [{ bot_id: sub.botId }] : []);
        for (const bot of bots) {
          await this.mainController.notificationService.notifySubscriptionExpiring(
            bot.bot_id || bot.botId,
            sub.owner_id || sub.ownerId,
            timeLeft,
          );
        }
      }
    } catch (error) {
      logger.error(
        "Failed to send expiration warnings",
        "SubscriptionManager",
        error,
      );
    }
  }

  async _checkExpiredSubscriptions() {
    const expired = await this.getExpiredSubscriptions();
    for (const sub of expired) {
      if (sub.status !== SUBSCRIPTION_STATUS.EXPIRED) {
        await this.expireSubscription(sub.id);
        await this.mainController.notificationService.notifySubscriptionExpired(
          sub.bots?.[0]?.bot_id || sub.botId || "Unknown",
          sub.owner_id || sub.ownerId,
        );
      }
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
   * Shutdown
   */
  async shutdown() {
    this.stopMonitoring();
  }

  // Helper methods for other managers
  async getSubscriptionIdByBotId(botId) {
    const sub = await this.getSubscription(botId);
    return sub ? sub.id : null;
  }
}

export default SubscriptionManager;
