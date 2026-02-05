/**
 * Token Manager
 * Handles all bot token-related operations for the Main Controller
 */

import DatabaseService from "../../shared/database/DatabaseService.js";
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
      const tokens = (await DatabaseService.get("tokens", "list")) || [];
      const index = tokens.findIndex((t) => t.botId === botId);

      if (index === -1) {
        throw new Error("Token entry not found for this bot.");
      }

      tokens[index].token = token;
      await DatabaseService.set("tokens", "list", tokens);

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
      const tokens = (await DatabaseService.get("tokens", "list")) || [];

      // Check if this token is already used by ANOTHER botId
      const tokenCollision = tokens.find(
        (t) => t.token === token && t.botId !== botId,
      );
      if (tokenCollision) {
        logger.warn(
          `Token collision: Token already exists for bot ${tokenCollision.botId}. Overwriting association to ${botId}.`,
          "TokenManager",
        );
        // Remove the old association
        const filteredTokens = tokens.filter((t) => t.token !== token);
        // Add/Update the new one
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
   * Migrate all data from one bot ID to another (Subscription, Profile, Token)
   * @param {string} oldBotId
   * @param {string} newBotId
   * @param {string} [newToken] - If specified, update the token as well
   */
  async migrateBotData(oldBotId, newBotId, newToken = null) {
    try {
      logger.info(`Migrating data: ${oldBotId} -> ${newBotId}`, "TokenManager");

      // 1. Migrate Subscription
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

      // 2. Migrate Profile
      const profiles =
        (await DatabaseService.get("subscriptions", "botProfiles")) || {};
      if (profiles[oldBotId]) {
        profiles[newBotId] = { ...profiles[oldBotId], botId: newBotId };
        delete profiles[oldBotId];
        await DatabaseService.set("subscriptions", "botProfiles", profiles);
      }

      // 3. Migrate Token
      const tokens = (await DatabaseService.get("tokens", "list")) || [];
      const tokenIndex = tokens.findIndex((t) => t.botId === oldBotId);

      if (tokenIndex !== -1) {
        tokens[tokenIndex].botId = newBotId;
        if (newToken) tokens[tokenIndex].token = newToken;

        // Ensure no duplicates for the new ID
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
