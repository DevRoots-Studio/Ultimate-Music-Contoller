/**
 * Sub-Controller
 * Integrated Music Bot Manager
 * Directly managed by Main Controller in the same process
 */

import logger from "../shared/utils/logger.js";
import BotManager from "./managers/BotManager.js";

export class SubController {
  constructor(mainController) {
    this.mainController = mainController; // Reference back to main
    this.botManager = null;
    this.isInitialized = false;
  }

  /**
   * Initialize the Sub-Controller
   */
  async initialize() {
    try {
      logger.custom(
        "🎵",
        "Initializing Local Sub-Controller System...",
        "SubController"
      );

      // Initialize Bot Manager
      this.botManager = new BotManager(this);
      await this.botManager.initialize();

      // Auto-start active subscriptions
      // We can now access MainController's SubscriptionManager directly!
      await this.restoreActiveBots();

      this.isInitialized = true;
      logger.success("Local Sub-Controller initialized", "SubController");
    } catch (error) {
      logger.failure(
        "Failed to initialize Sub-Controller",
        "SubController",
        error
      );
      throw error;
    }
  }

  /**
   * Restore and start all bots that should be running
   */
  async restoreActiveBots() {
    try {
      logger.info("Restoring active bots...", "SubController");
      const activeSubs =
        await this.mainController.subscriptionManager.getActiveSubscriptions();

      let count = 0;
      for (const sub of activeSubs) {
        // We can add a check here if we want to limit bots per "shard" or something,
        // but for now, we run everything.
        try {
          await this.botManager.startBot(sub.botId, sub);
          count++;
        } catch (err) {
          logger.error(
            `Failed to restore bot ${sub.botId}`,
            "SubController",
            err
          );
        }
      }
      logger.info(`Restored ${count} active bots`, "SubController");
    } catch (error) {
      logger.error("Error restoring bots", "SubController", error);
    }
  }

  // ==========================================
  //  DIRECT METHODS (Called by MainController)
  // ==========================================

  /**
   * Start a bot
   * @param {string} botId
   * @param {object} subscriptionData
   */
  async startBot(botId, subscriptionData) {
    return await this.botManager.startBot(botId, subscriptionData);
  }

  /**
   * Stop a bot
   * @param {string} botId
   */
  async stopBot(botId) {
    return await this.botManager.stopBot(botId);
  }

  /**
   * Restart a bot
   * @param {string} botId
   */
  async restartBot(botId) {
    return await this.botManager.restartBot(botId);
  }

  /**
   * Update a bot's profile live
   * @param {string} botId
   * @param {object} profileUpdate
   */
  async updateBotProfile(botId, profileUpdate) {
    // Find if bot is running
    if (this.botManager.isBotRunning(botId)) {
      return await this.botManager.updateBotProfile(botId, profileUpdate);
    }
    // If not running, data is already in DB (handled by ProfileManager), so nothing to do live.
  }

  /**
   * Get statistics
   */
  getStatistics() {
    return this.botManager.getStatistics();
  }

  /**
   * Graceful shutdown of all bots
   */
  async shutdown() {
    if (this.botManager) {
      await this.botManager.shutdown();
    }
  }
}

export default SubController;
