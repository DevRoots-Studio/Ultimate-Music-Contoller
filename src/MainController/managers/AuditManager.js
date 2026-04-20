/**
 * Audit Manager
 * Handles system audit logging and notification routing
 */

import SQLiteService from "../../shared/database/SQLiteService.js";
import logger from "../../shared/utils/logger.js";
import AuditRepository from "../../shared/database/repositories/AuditRepository.js";

export const LOG_CATEGORIES = {
  TOKENS: "tokens",
  LOW: "low",
  HIGH: "high",
  USES: "uses",
  REDEEMS: "redeems",
  CODE_GENERATES: "code_generates",
  START_WORKING: "start_working",
  PROFILES: "profiles",
};

export class AuditManager {
  constructor(mainController) {
    this.mainController = mainController;
    this.auditRepository = new AuditRepository();
  }

  /**
   * Initialize Audit Manager
   */
  async initialize() {
    logger.success("Audit Manager initialized", "AuditManager");
  }

  /**
   * Log a system action
   * @param {Object} params
   * @param {string} params.category - Category (tokens, low, high, etc.)
   * @param {string} params.action - Action name
   * @param {string} [params.userId] - User who did the action
   * @param {string} [params.serverId] - Associated guild/server ID
   * @param {string} [params.botId] - Associated bot ID
   * @param {Object} [params.details] - Additional JSON data
   * @param {string} [params.status] - success or failed
   */
  async log({
    category,
    action,
    userId = null,
    serverId = null,
    botId = null,
    details = {},
    status = "success",
  }) {
    try {
      if (!SQLiteService.initialized) return;

      const timestamp = new Date().toISOString();
      this.auditRepository.createLog({
        category,
        action,
        userId,
        serverId,
        botId,
        details,
        status,
      });

      // 2. Route to Notification Service for Discord logging
      await this.mainController.notificationService.logToDiscord(category, {
        action,
        userId,
        serverId,
        botId,
        details,
        status,
        timestamp,
      });

      logger.debug(`Audit Log [${category}]: ${action}`, "AuditManager");
    } catch (error) {
      logger.error("Failed to save audit log", "AuditManager", error);
    }
  }

  /**
   * Get log channel settings
   */
  async getLogSettings() {
    if (!SQLiteService.initialized) return [];
    return this.auditRepository.listLogSettings();
  }

  /**
   * Update log channel for a category
   */
  async updateLogChannel(category, channelId, isEnabled = 1) {
    if (!SQLiteService.initialized) return;

    this.auditRepository.updateLogChannel(category, channelId, isEnabled);

    logger.success(
      `Updated log channel for ${category}: ${channelId}`,
      "AuditManager",
    );
  }

  async listRecentLogs(limit = 10, category = null) {
    if (!SQLiteService.initialized) return [];
    return this.auditRepository.listRecent(limit, category);
  }

  async shutdown() {}
}

export default AuditManager;
