import SQLiteService from "../SQLiteService.js";
import BotRepository from "./BotRepository.js";

export class NotificationRepository {
  constructor() {
    this.botRepository = new BotRepository();
  }

  create({
    type,
    userId = null,
    ownerId = null,
    subscriptionId = null,
    botId = null,
    serverId = null,
    details = null,
    status = "sent",
    failureReason = null,
  }) {
    if (!this._isV2Schema()) {
      const serializedDetails =
        details && typeof details === "object" ? JSON.stringify(details) : details;

      return SQLiteService.run(
        `INSERT INTO notifications (type, user_id, owner_id, subscription_id, bot_id, server_id, details)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          type,
          userId,
          ownerId,
          subscriptionId,
          botId,
          serverId,
          serializedDetails || null,
        ],
      );
    }

    const stableBotId = botId
      ? this.botRepository.findStableIdByIdentity(botId)
      : null;
    const resolvedSubscriptionId = this._resolveSubscriptionId(
      subscriptionId,
      stableBotId,
    );
    const payloadJson = JSON.stringify({
      ownerId: ownerId ?? null,
      serverId: serverId ?? null,
      details:
        details && typeof details === "object"
          ? details
          : details
            ? { message: details }
            : null,
    });
    const targetUserId =
      this._normalizeText(userId) || this._normalizeText(ownerId) || "system";
    const sentAt = status === "sent" ? new Date().toISOString() : null;

    return SQLiteService.run(
      `INSERT INTO notifications (
        user_id,
        type,
        status,
        subscription_id,
        bot_id,
        payload_json,
        failure_reason,
        created_at,
        sent_at,
        read_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), ?, NULL)`,
      [
        targetUserId,
        type,
        status,
        resolvedSubscriptionId,
        stableBotId,
        payloadJson,
        failureReason,
        sentAt,
      ],
    );
  }

  listRecent(limit = 10, type = null) {
    const normalizedLimit = Math.max(1, Math.min(Number(limit) || 10, 25));
    const normalizedType = this._normalizeText(type);

    if (!this._isV2Schema()) {
      let sql = `SELECT
          created_at,
          type,
          user_id,
          owner_id,
          subscription_id,
          bot_id,
          server_id,
          details
        FROM notifications`;
      const params = [];

      if (normalizedType) {
        sql += " WHERE type = ?";
        params.push(normalizedType);
      }

      sql += " ORDER BY created_at DESC, id DESC LIMIT ?";
      params.push(normalizedLimit);
      return SQLiteService.all(sql, params);
    }

    let sql = `SELECT
        created_at,
        type,
        status,
        user_id,
        subscription_id,
        bot_id,
        payload_json
      FROM notifications`;
    const params = [];

    if (normalizedType) {
      sql += " WHERE type = ?";
      params.push(normalizedType);
    }

    sql += " ORDER BY created_at DESC, id DESC LIMIT ?";
    params.push(normalizedLimit);
    return SQLiteService.all(sql, params);
  }

  clearAll(type = null) {
    const normalizedType = this._normalizeText(type);
    if (!normalizedType) {
      return SQLiteService.run("DELETE FROM notifications");
    }

    return SQLiteService.run("DELETE FROM notifications WHERE type = ?", [
      normalizedType,
    ]);
  }

  _isV2Schema() {
    if (!SQLiteService.initialized || !SQLiteService.tableExists("notifications")) {
      return false;
    }

    return SQLiteService.getTableSchema("notifications").some(
      (column) => column.name === "payload_json",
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

  _normalizeText(value) {
    if (typeof value !== "string") {
      return null;
    }

    const normalized = value.trim();
    return normalized === "" ? null : normalized;
  }
}

export default NotificationRepository;
