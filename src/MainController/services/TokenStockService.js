/**
 * Token Stock Service
 * Monitors token stock levels and handles automatic health checks
 */

import logger from "../../shared/utils/logger.js";
import SQLiteService from "../../shared/database/SQLiteService.js";
import { Client, GatewayIntentBits } from "discord.js";
import TokenRepository from "../../shared/database/repositories/TokenRepository.js";

class TokenStockService {
  constructor(mainController) {
    this.mainController = mainController;
    this.checkInterval = null;
    this.lowStockThreshold = 5;
    this.tokenRepository = new TokenRepository();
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
      const tokens =
        await this.mainController.tokenManager.getTokensForHealthCheck();
      let invalidCount = 0;

      for (const tokenData of tokens) {
        const isValid = await this.validateToken(tokenData.token);

        if (!isValid) {
          this.tokenRepository.markBrokenById(tokenData.id);
          invalidCount++;
          logger.warn(
            `Token ${tokenData.clientId} marked as INVALID`,
            "TokenStockService",
          );

          // If this token is currently assigned to a bot, proactively stop the bot
          if (tokenData.usedByBotId) {
            try {
              await this.mainController.subControllerManager.stopBotInServer(
                tokenData.usedByBotId,
              );
            } catch (err) {
              logger.error(
                `Failed to stop bot ${tokenData.usedByBotId} for broken token`,
                "TokenStockService",
                err,
              );
            }
          }
        } else {
          this.tokenRepository.markValidatedById(tokenData.id);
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
      await client.destroy();
      return true;
    } catch (error) {
      if (error.code === 'TokenInvalid' || (error.message && error.message.toLowerCase().includes('token'))) {
        return false;
      }
      // If it's a network or rate limit error, assume the token is still valid to prevent mass breakages
      logger.error("Token validation encountered a non-token error (likely network/rate-limit), keeping as valid", "TokenStockService", error.message);
      return true;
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
   * Notify system owners about stock issues (delegates to NotificationService).
   * @param {string} type - "LOW_STOCK" or "LOW_HEALTH"
   * @param {Object} data
   */
  async notifyOwners(type, data) {
    try {
      if (this.mainController.notificationService) {
        await this.mainController.notificationService.notifyStockAlert(
          type,
          data,
        );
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
