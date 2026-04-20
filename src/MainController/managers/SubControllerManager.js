/**
 * SubController Manager
 * Bridges Main Controller logic with the Local SubController instance
 */

import logger from "../../shared/utils/logger.js";
import SubController from "../../SubController/SubController.js";

export class SubControllerManager {
  constructor(mainController) {
    this.mainController = mainController;
    this.localSubController = null;
  }

  /**
   * Initialize the local sub-controller
   */
  async initialize() {
    try {
      logger.info(
        "Initializing SubController Manager...",
        "SubControllerManager",
      );

      // Instantiate the actual SubController logic
      this.localSubController = new SubController(this.mainController);
      await this.localSubController.initialize();

      logger.success(
        "SubController Manager initialized",
        "SubControllerManager",
      );
    } catch (error) {
      logger.error(
        "Failed to initialize SubController Manager",
        "SubControllerManager",
        error,
      );
      throw error;
    }
  }

  // ==========================================
  //  PUBLIC API (Used by Commands/Dashboards)
  // ==========================================

  /**
   * Start a bot
   * @param {string} botId
   * @param {string} serverId (Unused in local mode, but kept for signature compatibility)
   * @param {object} subscriptionData
   */
  async startBotInServer(botId, serverId, subscriptionData, context = {}) {
    if (
      !context.skipGuard &&
      this.mainController.subscriptionService?.ensureStartable
    ) {
      await this.mainController.subscriptionService.ensureStartable(botId, {
        actorUserId: context.actorUserId || null,
        source: context.source || "subcontroller_start",
        serverId,
      });
    }

    // Direct call
    return await this.localSubController.startBot(botId, subscriptionData);
  }

  /**
   * Stop a bot
   * @param {string} botId
   */
  async stopBotInServer(botId) {
    // Direct call
    return await this.localSubController.stopBot(botId);
  }

  /**
   * Restart a bot
   * @param {string} botId
   */
  async restartBotInServer(botId) {
    // Direct call
    return await this.localSubController.restartBot(botId);
  }

  /**
   * Update a bot's profile stats live
   * Called by BotProfileManager
   */
  async sendProfileUpdate(botId, serverId, profileUpdate) {
    return await this.localSubController.updateBotProfile(botId, profileUpdate);
  }

  /**
   * Get all bots for a specific server
   */
  getBotsForServer(serverId) {
    return this.localSubController?.getBotsForServer(serverId) || [];
  }

  /**
   * Get available (not busy) bots for a specific server
   */
  getAvailableBotsForServer(serverId) {
    return this.localSubController?.getAvailableBotsForServer(serverId) || [];
  }

  /**
   * Get statistics
   */
  getStatistics() {
    return this.localSubController
      ? this.localSubController.getStatistics()
      : null;
  }

  /**
   * Shutdown
   */
  async shutdown() {
    if (this.localSubController) {
      await this.localSubController.shutdown();
    }
  }
}

export default SubControllerManager;
