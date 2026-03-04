/**
 * Token Stock Service
 * Monitors token stock levels and handles automatic health checks
 */

import logger from "../../shared/utils/logger.js";
import SQLiteService from "../../shared/database/SQLiteService.js";
import { Client, GatewayIntentBits } from "discord.js";

class TokenStockService {
  constructor(mainController) {
    this.mainController = mainController;
    this.checkInterval = null;
    this.lowStockThreshold = 5;
  }

  /**
   * Initialize the service
   */
  async initialize() {
    logger.info("Initializing Token Stock Service...", "TokenStockService");

    // Start health check loop every 1 hour
    this.startHealthCheckLoop(60 * 60 * 1000);

    logger.success("Token Stock Service initialized", "TokenStockService");
  }

  /**
   * Start health check loop
   * @param {number} interval - Interval in ms
   */
  startHealthCheckLoop(interval) {
    if (this.checkInterval) clearInterval(this.checkInterval);

    this.checkInterval = setInterval(() => {
      this.refreshTokens();
    }, interval);

    // Run first check after 1 minute
    setTimeout(() => this.refreshTokens(), 60000);
  }

  /**
   * Refresh all tokens in stock (validate them)
   */
  async refreshTokens() {
    if (!SQLiteService.initialized) return;

    logger.info("Starting token stock health check...", "TokenStockService");

    try {
      const tokens = SQLiteService.all(
        "SELECT * FROM tokens WHERE is_valid = 1",
      );
      let invalidCount = 0;

      for (const tokenData of tokens) {
        const isValid = await this.validateToken(tokenData.token);

        if (!isValid) {
          SQLiteService.run(
            "UPDATE tokens SET is_valid = 0, status = 'broken', last_validated_at = datetime('now') WHERE id = ?",
            [tokenData.id],
          );
          invalidCount++;
          logger.warn(
            `Token ${tokenData.client_id} marked as INVALID`,
            "TokenStockService",
          );

          // If this token is currently assigned to a bot, proactively stop the bot
          if (tokenData.used_by_bot_id) {
            try {
              await this.mainController.subControllerManager.stopBotInServer(
                tokenData.used_by_bot_id,
              );
            } catch (err) {
              logger.error(
                `Failed to stop bot ${tokenData.used_by_bot_id} for broken token`,
                "TokenStockService",
                err,
              );
            }
          }
        } else {
          SQLiteService.run(
            "UPDATE tokens SET last_validated_at = datetime('now') WHERE id = ?",
            [tokenData.id],
          );
        }
      }

      if (invalidCount > 0) {
        logger.warn(
          `Token health check complete. Found ${invalidCount} invalid tokens.`,
          "TokenStockService",
        );
        await this.notifyOwners("LOW_HEALTH", { invalidCount });
      } else {
        logger.success(
          "Token health check complete. All tokens valid.",
          "TokenStockService",
        );
      }

      // Check stock levels
      await this.checkStockLevels();
    } catch (error) {
      logger.error("Token health check failed", "TokenStockService", error);
    }
  }

  /**
   * Validate a single token with Discord API
   * @param {string} token
   * @returns {Promise<boolean>}
   */
  async validateToken(token) {
    try {
      const client = new Client({ intents: [GatewayIntentBits.Guilds] });
      await client.login(token);
      const clientId = client.user.id;
      await client.destroy();
      return true;
    } catch (error) {
      return false;
    }
  }

  /**
   * Check stock levels and notify owners if low
   */
  async checkStockLevels() {
    const status = await this.mainController.tokenManager.getStockStatus();

    if (status.available <= this.lowStockThreshold) {
      logger.warn(
        `Low token stock! Available: ${status.available}`,
        "TokenStockService",
      );
      await this.notifyOwners("LOW_STOCK", { available: status.available });
    }
  }

  /**
   * Notify system owners about stock issues
   * @param {string} type
   * @param {Object} data
   */
  async notifyOwners(type, data) {
    try {
      const config = this.mainController.config;
      const owners = config.PERMISSIONS?.OWNER_IDS || [];

      let message = "";
      if (type === "LOW_STOCK") {
        message = `⚠️ **Low Token Stock Alert**\nOnly \`${data.available}\` tokens left in stock pool. Please add more!`;
      } else if (type === "LOW_HEALTH") {
        message = `⚠️ **Token Health Alert**\nFound \`${data.invalidCount}\` invalid tokens in stock. They have been disabled.`;
      }

      // for (const ownerId of owners) {
      //   try {
      //     const user = await this.mainController.client.users.fetch(ownerId);
      //     if (user) await user.send(message);
      //   } catch (err) {
      //     logger.error(
      //       `Failed to notify owner ${ownerId}`,
      //       "TokenStockService",
      //       err,
      //     );
      //   }
      // }
      if (owners[0]) {
        try {
          const user = await this.mainController.client.users.fetch(owners[0]);
          if (user) await user.send(message);
        } catch (err) {
          logger.error(
            `Failed to notify owner ${owners[0]}`,
            "TokenStockService",
            err,
          );
        }
      }
    } catch (error) {
      logger.error("Failed to notify owners", "TokenStockService", error);
    }
  }

  /**
   * Stop the service
   */
  stop() {
    if (this.checkInterval) clearInterval(this.checkInterval);
  }
}

export default TokenStockService;
