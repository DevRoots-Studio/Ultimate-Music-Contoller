import logger from "../../shared/utils/logger.js";

class SystemControlService {
  constructor(mainController) {
    this.mainController = mainController;
  }

  async initialize() {
    logger.info("Initializing System Control Service...", "SystemControlService");
    logger.success(
      "System Control Service initialized",
      "SystemControlService",
    );
  }

  async getLiveStats() {
    const runningStats =
      this.mainController.subControllerManager?.getStatistics?.() || {
        total: 0,
        online: 0,
        offline: 0,
      };
    const activeSubscriptions =
      await this.mainController.subscriptionManager.getActiveSubscriptions();
    const expiredSubscriptions =
      await this.mainController.subscriptionManager.getExpiredSubscriptions();
    const tokenHealth = await this.mainController.tokenManager.getPoolHealth();

    return {
      subscriptions: {
        active: activeSubscriptions.length,
        expired: expiredSubscriptions.length,
      },
      bots: runningStats,
      tokens: tokenHealth,
    };
  }

  async listAuditLogs({ limit = 10, category = null }) {
    return this.mainController.auditManager.listRecentLogs(limit, category);
  }

  async listNotifications({ limit = 10, type = null }) {
    return this.mainController.notificationService.listRecentNotifications(
      limit,
      type,
    );
  }

  async clearNotifications({ type = null, actorUserId }) {
    const cleared =
      await this.mainController.notificationService.clearNotifications(type);

    await this.mainController.auditManager?.log({
      category: "high",
      action: "System Notifications Cleared",
      userId: actorUserId,
      details: {
        type: type || null,
        cleared,
      },
    });

    return cleared;
  }
}

export default SystemControlService;
