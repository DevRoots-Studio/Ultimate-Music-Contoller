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
          // Sync to JSON for now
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
        SQLiteService.run(
          `INSERT INTO tokens (client_id, token, is_used, used_by_bot_id, added_at, added_by)
           VALUES (?, ?, 1, ?, datetime('now'), 'SYSTEM')
           ON CONFLICT(client_id) DO UPDATE SET 
             token = excluded.token,
             is_used = 1,
             used_by_bot_id = excluded.used_by_bot_id,
             last_validated_at = datetime('now')`,
          [botId, token, botId],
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
        `INSERT INTO tokens (client_id, token, is_used, added_at, added_by, notes)
         VALUES (?, ?, 0, datetime('now'), ?, ?)
         ON CONFLICT(client_id) DO UPDATE SET 
           token = excluded.token,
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
      "SELECT * FROM tokens WHERE is_used = 0 AND is_valid = 1 LIMIT 1",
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
      const sql =
        typeof tokenIdOrClientId === "number"
          ? "UPDATE tokens SET is_used = 1, used_by_bot_id = ?, last_validated_at = datetime('now') WHERE id = ?"
          : "UPDATE tokens SET is_used = 1, used_by_bot_id = ?, last_validated_at = datetime('now') WHERE client_id = ?";

      SQLiteService.run(sql, [botId, tokenIdOrClientId]);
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
        "UPDATE tokens SET is_used = 0, used_by_bot_id = NULL WHERE used_by_bot_id = ?",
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
      "SELECT is_used, is_valid, COUNT(*) as count FROM tokens GROUP BY is_used, is_valid",
    );

    const result = { total: 0, available: 0, used: 0 };
    stats.forEach((s) => {
      if (s.is_used === 0 && s.is_valid === 1) result.available += s.count;
      if (s.is_used === 1) result.used += s.count;
      result.total += s.count;
    });

    return result;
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
