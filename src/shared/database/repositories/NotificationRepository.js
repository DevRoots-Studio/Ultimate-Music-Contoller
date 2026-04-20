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
      ) VALUES (?, ?, 'sent', ?, ?, ?, NULL, datetime('now'), datetime('now'), NULL)`,
      [targetUserId, type, resolvedSubscriptionId, stableBotId, payloadJson],
    );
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
