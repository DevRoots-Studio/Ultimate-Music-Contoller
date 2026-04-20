import SQLiteService from "../SQLiteService.js";
import BotRepository from "./BotRepository.js";

export class AuditRepository {
  constructor() {
    this.botRepository = new BotRepository();
  }

  createLog({
    category,
    action,
    userId = null,
    serverId = null,
    botId = null,
    details = {},
    status = "success",
  }) {
    const timestamp = new Date().toISOString();

    if (!this._isV2Schema()) {
      return SQLiteService.run(
        `INSERT INTO audit_logs (timestamp, category, user_id, guild_id, bot_id, action, details, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          timestamp,
          category,
          userId,
          serverId,
          botId,
          action,
          JSON.stringify(details),
          status,
        ],
      );
    }

    const normalizedDetails =
      details && typeof details === "object" && !Array.isArray(details)
        ? details
        : {};
    const stableBotId = botId
      ? this.botRepository.findStableIdByIdentity(botId)
      : null;
    const subscriptionId = this._resolveSubscriptionId(
      normalizedDetails.subscriptionId || normalizedDetails.subId || null,
      stableBotId,
    );
    const licenseCode = this._resolveLicenseCode(
      normalizedDetails.code || normalizedDetails.licenseCode || null,
    );
    const targetType =
      stableBotId
        ? "bot"
        : subscriptionId
          ? "subscription"
          : licenseCode
            ? "license"
            : "system";
    const targetId = stableBotId || subscriptionId || licenseCode || null;

    return SQLiteService.run(
      `INSERT INTO audit_logs (
        actor_user_id,
        actor_role,
        action,
        target_type,
        target_id,
        subscription_id,
        bot_id,
        token_id,
        license_code,
        status,
        summary,
        details_json,
        request_id,
        created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, NULL, ?)`,
      [
        userId,
        userId ? null : "system",
        action,
        targetType,
        targetId,
        subscriptionId,
        stableBotId,
        licenseCode,
        status,
        category ? `${category}: ${action}` : action,
        JSON.stringify(normalizedDetails),
        timestamp,
      ],
    );
  }

  listLogSettings() {
    if (!SQLiteService.tableExists("log_channel_settings")) {
      return [];
    }

    return SQLiteService.all("SELECT * FROM log_channel_settings");
  }

  updateLogChannel(category, channelId, isEnabled = 1) {
    return SQLiteService.run(
      "UPDATE log_channel_settings SET channel_id = ?, is_enabled = ? WHERE category = ?",
      [channelId, isEnabled ? 1 : 0, category],
    );
  }

  listRecent(limit = 10, category = null) {
    const normalizedLimit = Math.max(1, Math.min(Number(limit) || 10, 25));
    const normalizedCategory = this._normalizeText(category);

    if (!this._isV2Schema()) {
      let sql = `SELECT
          timestamp,
          category,
          action,
          status,
          user_id,
          guild_id AS server_id,
          bot_id,
          details
        FROM audit_logs`;
      const params = [];

      if (normalizedCategory) {
        sql += " WHERE category = ?";
        params.push(normalizedCategory);
      }

      sql += " ORDER BY timestamp DESC, id DESC LIMIT ?";
      params.push(normalizedLimit);
      return SQLiteService.all(sql, params);
    }

    let sql = `SELECT
        created_at AS timestamp,
        summary,
        action,
        status,
        actor_user_id AS user_id,
        target_type,
        target_id,
        subscription_id,
        bot_id,
        license_code,
        details_json
      FROM audit_logs`;
    const params = [];

    if (normalizedCategory) {
      sql += " WHERE summary LIKE ?";
      params.push(`${normalizedCategory}:%`);
    }

    sql += " ORDER BY created_at DESC, id DESC LIMIT ?";
    params.push(normalizedLimit);
    return SQLiteService.all(sql, params);
  }

  _isV2Schema() {
    if (!SQLiteService.initialized || !SQLiteService.tableExists("audit_logs")) {
      return false;
    }

    return SQLiteService.getTableSchema("audit_logs").some(
      (column) => column.name === "actor_user_id",
    );
  }

  _resolveSubscriptionId(subscriptionId, stableBotId) {
    const candidate = this._normalizeText(subscriptionId);
    if (candidate) {
      const row = SQLiteService.get(
        "SELECT id FROM subscriptions WHERE id = ?",
        [candidate],
      );
      if (row?.id) {
        return row.id;
      }
    }

    if (!stableBotId) {
      return null;
    }

    const row = SQLiteService.get(
      "SELECT subscription_id FROM bots WHERE id = ?",
      [stableBotId],
    );
    return row?.subscription_id || null;
  }

  _resolveLicenseCode(licenseCode) {
    const candidate = this._normalizeText(licenseCode);
    if (!candidate) {
      return null;
    }

    const row = SQLiteService.get(
      "SELECT code FROM license_codes WHERE code = ?",
      [candidate],
    );
    return row?.code || null;
  }

  _normalizeText(value) {
    if (typeof value !== "string") {
      return null;
    }

    const normalized = value.trim();
    return normalized === "" ? null : normalized;
  }
}

export default AuditRepository;
