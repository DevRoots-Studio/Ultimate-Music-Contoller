import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import SQLiteService from "../../shared/database/SQLiteService.js";
import logger from "../../shared/utils/logger.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, "../../..");
const BACKUP_DIR = path.join(PROJECT_ROOT, "database", "backups");

const RESET_SCOPES = Object.freeze({
  ALL: "all",
  SUBSCRIPTIONS: "subscriptions",
  TOKENS: "tokens",
  LICENSES: "licenses",
  NOTIFICATIONS: "notifications",
  AUDIT: "audit",
});

const RUNTIME_RESET_SCOPES = new Set([
  RESET_SCOPES.ALL,
  RESET_SCOPES.SUBSCRIPTIONS,
  RESET_SCOPES.TOKENS,
]);

class SystemControlService {
  constructor(mainController) {
    this.mainController = mainController;
    this.sqliteService = mainController?.sqliteService || SQLiteService;
  }

  async initialize() {
    logger.info(
      "Initializing System Control Service...",
      "SystemControlService",
    );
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

  async getValidationReport() {
    const integrity =
      await this.mainController.integrityService?.runAllChecks?.();

    if (!integrity) {
      return { ok: true, issues: [] };
    }

    return integrity;
  }

  async resetScope({ scope, actorUserId }) {
    const normalizedScope = this._normalizeResetScope(scope);
    const backupPath = await this._createBackup(normalizedScope);
    const stoppedBots = await this._stopRuntimeBotsIfNeeded(normalizedScope);
    const summary = this.sqliteService.transaction(() =>
      this._executeScopedReset(normalizedScope),
    );

    logger.warn(
      `System reset executed for scope=${normalizedScope}`,
      "SystemControlService",
    );

    if (
      normalizedScope !== RESET_SCOPES.ALL &&
      normalizedScope !== RESET_SCOPES.AUDIT
    ) {
      await this.mainController.auditManager?.log({
        category: "high",
        action: "System Reset Executed",
        userId: actorUserId,
        details: {
          scope: normalizedScope,
          backupPath,
          stoppedBots,
          changes: summary.changes,
        },
      });
    }

    return {
      scope: normalizedScope,
      backupPath,
      stoppedBots,
      changes: summary.changes,
    };
  }

  _executeScopedReset(scope) {
    switch (scope) {
      case RESET_SCOPES.SUBSCRIPTIONS:
        return this._resetSubscriptionsScope();
      case RESET_SCOPES.TOKENS:
        return this._resetTokensScope();
      case RESET_SCOPES.LICENSES:
        return this._resetLicensesScope();
      case RESET_SCOPES.NOTIFICATIONS:
        return this._resetNotificationsScope();
      case RESET_SCOPES.AUDIT:
        return this._resetAuditScope();
      case RESET_SCOPES.ALL:
        return this._resetAllScope();
      default:
        throw new Error(`Unsupported reset scope: ${scope}`);
    }
  }

  _resetSubscriptionsScope() {
    const summary = { changes: [] };

    this._recordChange(
      summary,
      "tokens.released",
      this._releaseLegacySubscriptionTokens(),
    );
    this._recordChange(
      summary,
      "tokens_v2.released",
      this._releaseV2SubscriptionTokens(),
    );
    this._recordChange(
      summary,
      "license_usage.detached",
      this._detachV2LicenseUsageSubscriptions(),
    );
    this._recordChange(
      summary,
      "license_usage.deleted",
      this._deleteLegacyLicenseUsageForSubscriptions(),
    );
    this._recordChange(
      summary,
      "notifications.deleted",
      this._deleteRows(
        "notifications",
        "subscription_id IS NOT NULL OR bot_id IS NOT NULL",
      ),
    );
    this._recordChange(
      summary,
      "notifications_v2.deleted",
      this._deleteRows(
        "notifications_v2",
        "subscription_id IS NOT NULL OR bot_id IS NOT NULL",
      ),
    );
    this._recordChange(
      summary,
      "bot_profiles.deleted",
      this._deleteRows("bot_profiles"),
    );
    this._recordChange(
      summary,
      "bot_profiles_v2.deleted",
      this._deleteRows("bot_profiles_v2"),
    );
    this._recordChange(summary, "bots.deleted", this._deleteRows("bots"));
    this._recordChange(summary, "bots_v2.deleted", this._deleteRows("bots_v2"));
    this._recordChange(
      summary,
      "subscription_admins.deleted",
      this._deleteRows("subscription_admins"),
    );
    this._recordChange(
      summary,
      "subscription_admins_v2.deleted",
      this._deleteRows("subscription_admins_v2"),
    );
    this._recordChange(
      summary,
      "subscriptions.deleted",
      this._deleteRows("subscriptions"),
    );
    this._recordChange(
      summary,
      "subscriptions_v2.deleted",
      this._deleteRows("subscriptions_v2"),
    );
    this._resetSequences(summary, [
      "notifications",
      "notifications_v2",
      "license_usage",
      "license_usage_v2",
      "bots",
      "bots_v2",
      "subscriptions",
      "subscriptions_v2",
    ]);

    return summary;
  }

  _resetTokensScope() {
    const summary = { changes: [] };

    this._recordChange(
      summary,
      "bot_profiles.deleted",
      this._deleteRows("bot_profiles"),
    );
    this._recordChange(
      summary,
      "bot_profiles_v2.deleted",
      this._deleteRows("bot_profiles_v2"),
    );
    this._recordChange(summary, "bots.deleted", this._deleteRows("bots"));
    this._recordChange(summary, "bots_v2.deleted", this._deleteRows("bots_v2"));
    this._recordChange(summary, "tokens.deleted", this._deleteRows("tokens"));
    this._recordChange(
      summary,
      "tokens_v2.deleted",
      this._deleteRows("tokens_v2"),
    );
    this._resetSequences(summary, ["bots", "bots_v2", "tokens", "tokens_v2"]);

    return summary;
  }

  _resetLicensesScope() {
    const summary = { changes: [] };

    this._recordChange(
      summary,
      "license_usage.deleted",
      this._deleteRows("license_usage"),
    );
    this._recordChange(
      summary,
      "license_usage_v2.deleted",
      this._deleteRows("license_usage_v2"),
    );
    this._recordChange(
      summary,
      "license_codes.deleted",
      this._deleteRows("license_codes"),
    );
    this._recordChange(
      summary,
      "license_codes_v2.deleted",
      this._deleteRows("license_codes_v2"),
    );
    this._resetSequences(summary, [
      "license_usage",
      "license_usage_v2",
      "license_codes",
      "license_codes_v2",
    ]);

    return summary;
  }

  _resetNotificationsScope() {
    const summary = { changes: [] };

    this._recordChange(
      summary,
      "notifications.deleted",
      this._deleteRows("notifications"),
    );
    this._recordChange(
      summary,
      "notifications_v2.deleted",
      this._deleteRows("notifications_v2"),
    );
    this._resetSequences(summary, ["notifications", "notifications_v2"]);

    return summary;
  }

  _resetAuditScope() {
    const summary = { changes: [] };

    this._recordChange(
      summary,
      "audit_logs.deleted",
      this._deleteRows("audit_logs"),
    );
    this._recordChange(
      summary,
      "audit_logs_v2.deleted",
      this._deleteRows("audit_logs_v2"),
    );
    this._recordChange(summary, "logs.deleted", this._deleteRows("logs"));
    this._resetSequences(summary, ["audit_logs", "audit_logs_v2", "logs"]);

    return summary;
  }

  _resetAllScope() {
    const summary = { changes: [] };

    this._recordChange(
      summary,
      "notifications.deleted",
      this._deleteRows("notifications"),
    );
    this._recordChange(
      summary,
      "notifications_v2.deleted",
      this._deleteRows("notifications_v2"),
    );
    this._recordChange(
      summary,
      "audit_logs.deleted",
      this._deleteRows("audit_logs"),
    );
    this._recordChange(
      summary,
      "audit_logs_v2.deleted",
      this._deleteRows("audit_logs_v2"),
    );
    this._recordChange(summary, "logs.deleted", this._deleteRows("logs"));
    this._recordChange(
      summary,
      "license_usage.deleted",
      this._deleteRows("license_usage"),
    );
    this._recordChange(
      summary,
      "license_usage_v2.deleted",
      this._deleteRows("license_usage_v2"),
    );
    this._recordChange(
      summary,
      "bot_profiles.deleted",
      this._deleteRows("bot_profiles"),
    );
    this._recordChange(
      summary,
      "bot_profiles_v2.deleted",
      this._deleteRows("bot_profiles_v2"),
    );
    this._recordChange(
      summary,
      "subscription_admins.deleted",
      this._deleteRows("subscription_admins"),
    );
    this._recordChange(
      summary,
      "subscription_admins_v2.deleted",
      this._deleteRows("subscription_admins_v2"),
    );
    this._recordChange(summary, "bots.deleted", this._deleteRows("bots"));
    this._recordChange(summary, "bots_v2.deleted", this._deleteRows("bots_v2"));
    this._recordChange(
      summary,
      "license_codes.deleted",
      this._deleteRows("license_codes"),
    );
    this._recordChange(
      summary,
      "license_codes_v2.deleted",
      this._deleteRows("license_codes_v2"),
    );
    this._recordChange(
      summary,
      "subscriptions.deleted",
      this._deleteRows("subscriptions"),
    );
    this._recordChange(
      summary,
      "subscriptions_v2.deleted",
      this._deleteRows("subscriptions_v2"),
    );
    this._recordChange(summary, "tokens.deleted", this._deleteRows("tokens"));
    this._recordChange(
      summary,
      "tokens_v2.deleted",
      this._deleteRows("tokens_v2"),
    );
    this._recordChange(
      summary,
      "log_channel_settings.deleted",
      this._deleteRows("log_channel_settings"),
    );
    this._recordChange(summary, "config.deleted", this._deleteRows("config"));
    this._resetSequences(summary, [
      "notifications",
      "notifications_v2",
      "audit_logs",
      "audit_logs_v2",
      "logs",
      "license_usage",
      "license_usage_v2",
      "bots",
      "bots_v2",
      "license_codes",
      "license_codes_v2",
      "subscriptions",
      "subscriptions_v2",
      "tokens",
      "tokens_v2",
    ]);

    return summary;
  }

  _releaseLegacySubscriptionTokens() {
    if (!this._tableExists("tokens")) {
      return 0;
    }

    const updates = this.sqliteService.run(
      `UPDATE tokens
       SET is_used = 0,
           used_by_bot_id = NULL,
           subscription_id = NULL,
           status = 'available',
           last_validated_at = datetime('now')
       WHERE used_by_bot_id IS NOT NULL
          OR subscription_id IS NOT NULL
          OR status = 'assigned'`,
    );
    return Number(updates?.changes || 0);
  }

  _releaseV2SubscriptionTokens() {
    if (!this._tableExists("tokens_v2") || !this._tableExists("bots_v2")) {
      return 0;
    }

    const updates = this.sqliteService.run(
      `UPDATE tokens_v2
       SET state = 'available',
           last_validated_at = datetime('now')
       WHERE id IN (
         SELECT DISTINCT token_id
         FROM bots_v2
         WHERE token_id IS NOT NULL
       )`,
    );
    return Number(updates?.changes || 0);
  }

  _detachV2LicenseUsageSubscriptions() {
    if (!this._tableExists("license_usage_v2")) {
      return 0;
    }

    const updates = this.sqliteService.run(
      `UPDATE license_usage_v2
       SET subscription_id = NULL
       WHERE subscription_id IS NOT NULL`,
    );
    return Number(updates?.changes || 0);
  }

  _deleteLegacyLicenseUsageForSubscriptions() {
    if (!this._tableExists("license_usage")) {
      return 0;
    }

    const deletes = this.sqliteService.run(
      `DELETE FROM license_usage
       WHERE subscription_id IS NOT NULL`,
    );
    return Number(deletes?.changes || 0);
  }

  async _stopRuntimeBotsIfNeeded(scope) {
    if (!RUNTIME_RESET_SCOPES.has(scope)) {
      return 0;
    }

    const botManager =
      this.mainController.subControllerManager?.localSubController?.botManager;
    if (!botManager?.bots || !(botManager.bots instanceof Map)) {
      return 0;
    }

    const runningBotIds = Array.from(botManager.bots.keys());
    for (const botId of runningBotIds) {
      await this.mainController.subControllerManager
        ?.stopBotInServer(botId)
        .catch(() => null);
    }

    return runningBotIds.length;
  }

  async _createBackup(scope) {
    if (!fs.existsSync(BACKUP_DIR)) {
      fs.mkdirSync(BACKUP_DIR, { recursive: true });
    }

    const safeScope = scope.replace(/[^a-z0-9_-]/gi, "_");
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const backupPath = path.join(
      BACKUP_DIR,
      `pre-reset-${safeScope}-${timestamp}.sqlite`,
    );

    await this.sqliteService.getConnection().backup(backupPath);
    return backupPath;
  }

  _normalizeResetScope(scope) {
    const normalized = String(scope || "")
      .trim()
      .toLowerCase();

    if (!Object.values(RESET_SCOPES).includes(normalized)) {
      throw new Error(
        "Unsupported reset scope. Use all, subscriptions, tokens, licenses, notifications, or audit.",
      );
    }

    return normalized;
  }

  _recordChange(summary, name, count) {
    summary.changes.push({
      name,
      count: Number(count || 0),
    });
  }

  _resetSequences(summary, tables) {
    if (!this._tableExists("sqlite_sequence")) {
      return;
    }

    const existingTables = tables.filter((table) => this._tableExists(table));
    if (existingTables.length === 0) {
      return;
    }

    const placeholders = existingTables.map(() => "?").join(", ");
    const result = this.sqliteService.run(
      `DELETE FROM sqlite_sequence WHERE name IN (${placeholders})`,
      existingTables,
    );
    this._recordChange(summary, "sqlite_sequence.reset", result?.changes || 0);
  }

  _deleteRows(tableName, whereClause = null, params = []) {
    if (!this._tableExists(tableName)) {
      return 0;
    }

    const sql = whereClause
      ? `DELETE FROM ${tableName} WHERE ${whereClause}`
      : `DELETE FROM ${tableName}`;
    const result = this.sqliteService.run(sql, params);
    return Number(result?.changes || 0);
  }

  _tableExists(tableName) {
    return (
      this.sqliteService?.initialized &&
      this.sqliteService.tableExists(tableName)
    );
  }
}

export default SystemControlService;
