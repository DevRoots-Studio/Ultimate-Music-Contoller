/**
 * Token Manager
 * Handles all bot token-related operations for the Main Controller
 * Updated for Multi-Bot Subscription System and SQLite Stock Management
 */

import DatabaseService from "../../shared/database/DatabaseService.js";
import SQLiteService from "../../shared/database/SQLiteService.js";
import logger from "../../shared/utils/logger.js";

export class TokenManager {
  constructor(mainController) {
    this.mainController = mainController;
  }

  /**
   * Initialize token manager
   */
  async initialize() {
    logger.info("Initializing Token Manager...", "TokenManager");
    logger.success("Token Manager initialized", "TokenManager");
  }

  /**
   * Get token for a bot
   * @param {string} botId - Bot client ID
   * @returns {Promise<string|null>} Token or null
   */
  async getToken(botId) {
    try {
      // Check SQLite first (new system)
      if (SQLiteService.initialized) {
        const entry = SQLiteService.get(
          "SELECT token FROM tokens WHERE used_by_bot_id = ?",
          [botId],
        );
        if (entry) return entry.token;
      }

      // Fallback to JSON (old system)
      const tokens = (await DatabaseService.get("tokens", "list")) || [];
      const entry = tokens.find((t) => t.botId === botId);
      return entry ? entry.token : null;
    } catch (error) {
      logger.error(
        `Failed to get token for bot ${botId}`,
        "TokenManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Find a botId by its token value
   * @param {string} token - The token to search for
   */
  async getTokenByValue(token) {
    try {
      // Check SQLite first
      if (SQLiteService.initialized) {
        const entry = SQLiteService.get(
          "SELECT used_by_bot_id as botId FROM tokens WHERE token = ?",
          [token],
        );
        if (entry && entry.botId) return entry.botId;
      }

      const tokens = (await DatabaseService.get("tokens", "list")) || [];
      const entry = tokens.find((t) => t.token === token);
      return entry ? entry.botId : null;
    } catch (error) {
      logger.error("Failed to find bot by token", "TokenManager", error);
      return null;
    }
  }

  /**
   * Update token for a bot
   * @param {string} botId - Bot client ID
   * @param {string} token - New token
   * @returns {Promise<void>}
   */
  async updateToken(botId, token) {
    try {
      if (SQLiteService.initialized) {
        const updated = SQLiteService.run(
          "UPDATE tokens SET token = ?, last_validated_at = datetime('now') WHERE used_by_bot_id = ?",
          [token, botId],
        );
        if (updated.changes > 0) {
          logger.success(
            `Token updated (SQLite) for bot ${botId}`,
            "TokenManager",
          );
        }
      }

      const tokens = (await DatabaseService.get("tokens", "list")) || [];
      const index = tokens.findIndex((t) => t.botId === botId);

      if (index !== -1) {
        tokens[index].token = token;
        await DatabaseService.set("tokens", "list", tokens);
      }

      logger.success(`Token updated for bot ${botId}`, "TokenManager");
    } catch (error) {
      logger.error(
        `Failed to update token for bot ${botId}`,
        "TokenManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Add or update token for a bot
   * @param {string} botId - Bot client ID
   * @param {string} token - Token
   * @param {string} serverId - Server ID
   * @returns {Promise<void>}
   */
  async setToken(botId, token, serverId) {
    try {
      if (SQLiteService.initialized) {
        // Resolve subscription_id for this bot if it exists
        let subscriptionId = null;
        try {
          subscriptionId =
            await this.mainController.subscriptionManager.getSubscriptionIdByBotId(
              botId,
            );
        } catch {
          subscriptionId = null;
        }

        SQLiteService.run(
          `INSERT INTO tokens (client_id, token, is_used, is_valid, status, used_by_bot_id, subscription_id, added_at, added_by)
           VALUES (?, ?, 1, 1, 'assigned', ?, ?, datetime('now'), 'SYSTEM')
           ON CONFLICT(client_id) DO UPDATE SET 
             token = excluded.token,
             is_used = 1,
             is_valid = 1,
             status = 'assigned',
             used_by_bot_id = excluded.used_by_bot_id,
             subscription_id = COALESCE(excluded.subscription_id, subscription_id),
             last_validated_at = datetime('now')`,
          [botId, token, botId, subscriptionId],
        );
      }

      const tokens = (await DatabaseService.get("tokens", "list")) || [];
      const tokenCollision = tokens.find(
        (t) => t.token === token && t.botId !== botId,
      );
      if (tokenCollision) {
        logger.warn(
          `Token collision: Token already exists for bot ${tokenCollision.botId}. Overwriting association to ${botId}.`,
          "TokenManager",
        );
        const filteredTokens = tokens.filter((t) => t.token !== token);
        const existingIndex = filteredTokens.findIndex(
          (t) => t.botId === botId,
        );
        if (existingIndex !== -1) {
          filteredTokens[existingIndex].token = token;
          if (serverId) filteredTokens[existingIndex].serverId = serverId;
        } else {
          filteredTokens.push({ botId, token, serverId });
        }
        await DatabaseService.set("tokens", "list", filteredTokens);
      } else {
        const existingIndex = tokens.findIndex((t) => t.botId === botId);
        if (existingIndex !== -1) {
          tokens[existingIndex].token = token;
          if (serverId) tokens[existingIndex].serverId = serverId;
        } else {
          tokens.push({ botId, token, serverId });
        }
        await DatabaseService.set("tokens", "list", tokens);
      }

      logger.success(`Token set for bot ${botId}`, "TokenManager");
    } catch (error) {
      logger.error(
        `Failed to set token for bot ${botId}`,
        "TokenManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Add a token to the stock pool
   * @param {string} clientId - Bot client ID
   * @param {string} token - Bot token
   * @param {string} addedBy - ID of user who added the token
   * @param {string} [notes] - Optional notes
   */
  async addTokenToStock(clientId, token, addedBy, notes = null) {
    if (!SQLiteService.initialized) {
      throw new Error("SQLiteService not initialized. Cannot manage stock.");
    }

    try {
      SQLiteService.run(
        `INSERT INTO tokens (client_id, token, is_used, is_valid, status, added_at, added_by, notes)
         VALUES (?, ?, 0, 1, 'available', datetime('now'), ?, ?)
         ON CONFLICT(client_id) DO UPDATE SET 
           token = excluded.token,
           is_used = 0,
           is_valid = 1,
           status = 'available',
           notes = excluded.notes,
           last_validated_at = datetime('now')`,
        [clientId, token, addedBy, notes],
      );

      logger.success(`Token ${clientId} added to stock pool`, "TokenManager");
    } catch (error) {
      logger.error(
        `Failed to add token ${clientId} to stock`,
        "TokenManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Get an available token from the stock
   * @returns {Promise<Object|null>} Token object or null
   */
  async getAvailableToken() {
    if (!SQLiteService.initialized) {
      throw new Error("SQLiteService not initialized.");
    }

    return SQLiteService.get(
      "SELECT * FROM tokens WHERE status = 'available' LIMIT 1",
    );
  }

  /**
   * Mark a token as used and assign it to a bot
   * @param {number|string} tokenIdOrClientId
   * @param {string} botId
   */
  async assignTokenToBot(tokenIdOrClientId, botId) {
    if (!SQLiteService.initialized) {
      throw new Error("SQLiteService not initialized.");
    }

    try {
      // Resolve subscription for this bot (if any) so we can store subscription_id alongside assignment
      let subscriptionId = null;
      try {
        subscriptionId =
          await this.mainController.subscriptionManager.getSubscriptionIdByBotId(
            botId,
          );
      } catch {
        subscriptionId = null;
      }

      const sql =
        typeof tokenIdOrClientId === "number"
          ? "UPDATE tokens SET is_used = 1, is_valid = 1, status = 'assigned', used_by_bot_id = ?, subscription_id = COALESCE(?, subscription_id), last_validated_at = datetime('now') WHERE id = ?"
          : "UPDATE tokens SET is_used = 1, is_valid = 1, status = 'assigned', used_by_bot_id = ?, subscription_id = COALESCE(?, subscription_id), last_validated_at = datetime('now') WHERE client_id = ?";

      SQLiteService.run(sql, [botId, subscriptionId, tokenIdOrClientId]);
      logger.success(`Token assigned to bot ${botId}`, "TokenManager");
    } catch (error) {
      logger.error(
        `Failed to assign token to bot ${botId}`,
        "TokenManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Mark a token as unused (e.g. when bot is deleted)
   * @param {string} botId
   */
  async releaseTokenFromBot(botId) {
    if (!SQLiteService.initialized) {
      throw new Error("SQLiteService not initialized.");
    }

    try {
      SQLiteService.run(
        "UPDATE tokens SET is_used = 0, is_valid = 1, status = 'available', used_by_bot_id = NULL, subscription_id = NULL WHERE used_by_bot_id = ?",
        [botId],
      );
      logger.success(`Token released from bot ${botId}`, "TokenManager");
    } catch (error) {
      logger.error(
        `Failed to release token from bot ${botId}`,
        "TokenManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Get current stock status
   * @returns {Promise<Object>} Status object
   */
  async getStockStatus() {
    if (!SQLiteService.initialized) return { total: 0, available: 0, used: 0 };

    const stats = SQLiteService.all(
      "SELECT status, COUNT(*) as count FROM tokens GROUP BY status",
    );

    const result = { total: 0, available: 0, used: 0 };
    stats.forEach((s) => {
      const status = s.status || "available";
      if (status === "available") result.available += s.count;
      if (status === "assigned") result.used += s.count;
      result.total += s.count;
    });

    return result;
  }

  /**
   * Development/diagnostic helper to check basic token invariants.
   * Can be wired to an owner-only command or used from scripts.
   */
  async assertInvariants() {
    if (!SQLiteService.initialized) {
      return { ok: true, issues: [] };
    }

    const issues = [];

    // Tokens marked assigned but missing bot or subscription
    const assignedWithMissingLinks = SQLiteService.all(
      `SELECT t.id, t.client_id, t.used_by_bot_id, t.subscription_id
       FROM tokens t
       WHERE t.status = 'assigned'
         AND (t.used_by_bot_id IS NULL
              OR NOT EXISTS (SELECT 1 FROM bots b WHERE b.bot_id = t.used_by_bot_id)
              OR t.subscription_id IS NULL
              OR NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.id = t.subscription_id))`,
    );
    if (assignedWithMissingLinks.length > 0) {
      issues.push({
        type: "ASSIGNED_TOKEN_WITHOUT_VALID_LINKS",
        count: assignedWithMissingLinks.length,
        samples: assignedWithMissingLinks.slice(0, 5),
      });
    }

    // Tokens with subscription_id but no used_by_bot_id
    const subWithoutBot = SQLiteService.all(
      `SELECT id, client_id, used_by_bot_id, subscription_id
       FROM tokens
       WHERE subscription_id IS NOT NULL AND used_by_bot_id IS NULL`,
    );
    if (subWithoutBot.length > 0) {
      issues.push({
        type: "TOKEN_WITH_SUBSCRIPTION_BUT_NO_BOT",
        count: subWithoutBot.length,
        samples: subWithoutBot.slice(0, 5),
      });
    }

    return { ok: issues.length === 0, issues };
  }

  /**
   * Migrate all data from one bot ID to another (Subscription, Profile, Token)
   * @param {string} oldBotId
   * @param {string} newBotId
   * @param {string} [newToken] - If specified, update the token as well
   */
  async migrateBotData(oldBotId, newBotId, newToken = null) {
    try {
      logger.info(`Migrating data: ${oldBotId} -> ${newBotId}`, "TokenManager");

      // SQLite Migration (Phase 1-4)
      if (SQLiteService.initialized) {
        SQLiteService.transaction(() => {
          // Update bot ID in bots table
          SQLiteService.run("UPDATE bots SET bot_id = ? WHERE bot_id = ?", [
            newBotId,
            oldBotId,
          ]);

          // Update bot ID in bot_profiles table
          SQLiteService.run(
            "UPDATE bot_profiles SET bot_id = ? WHERE bot_id = ?",
            [newBotId, oldBotId],
          );

          // Update used_by_bot_id in tokens table
          SQLiteService.run(
            "UPDATE tokens SET used_by_bot_id = ? WHERE used_by_bot_id = ?",
            [newBotId, oldBotId],
          );

          if (newToken) {
            SQLiteService.run(
              "UPDATE tokens SET token = ?, last_validated_at = datetime('now') WHERE used_by_bot_id = ?",
              [newToken, newBotId],
            );
          }
        });
      }

      // JSON Migration (Backward Compatibility)
      const subscriptions =
        (await DatabaseService.get("subscriptions", "list")) || [];
      const subIndex = subscriptions.findIndex((s) => s.botId === oldBotId);
      if (subIndex !== -1) {
        const oldSub = subscriptions[subIndex];
        const newSubIndex = subscriptions.findIndex(
          (s) => s.botId === newBotId,
        );
        const migratedSub = {
          ...oldSub,
          botId: newBotId,
          updatedAt: new Date().toISOString(),
        };
        if (newSubIndex !== -1) {
          subscriptions[newSubIndex] = {
            ...migratedSub,
            id: subscriptions[newSubIndex].id,
          };
          subscriptions.splice(subIndex, 1);
        } else {
          subscriptions[subIndex] = migratedSub;
        }
        await DatabaseService.set("subscriptions", "list", subscriptions);
      }

      const profiles =
        (await DatabaseService.get("subscriptions", "botProfiles")) || {};
      if (profiles[oldBotId]) {
        profiles[newBotId] = { ...profiles[oldBotId], botId: newBotId };
        delete profiles[oldBotId];
        await DatabaseService.set("subscriptions", "botProfiles", profiles);
      }

      const tokens = (await DatabaseService.get("tokens", "list")) || [];
      const tokenIndex = tokens.findIndex((t) => t.botId === oldBotId);
      if (tokenIndex !== -1) {
        tokens[tokenIndex].botId = newBotId;
        if (newToken) tokens[tokenIndex].token = newToken;
        const finalTokens = tokens.filter(
          (t, i) => t.botId !== newBotId || i === tokenIndex,
        );
        await DatabaseService.set("tokens", "list", finalTokens);
      } else if (newToken) {
        await this.setToken(newBotId, newToken);
      }

      logger.success(
        `Successfully migrated all data to ${newBotId}`,
        "TokenManager",
      );
    } catch (error) {
      logger.error("Migration failed", "TokenManager", error);
      throw error;
    }
  }
}

export default TokenManager;
