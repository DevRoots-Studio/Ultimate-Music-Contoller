import db from "../SQLiteService.js";
import { findContext } from "./context.js";

export class NotificationRepository {
  create({
    type,
    userId = null,
    ownerId = null,
    subscriptionId = null,
    botId = null,
    guildId = null,
    details = null,
    status = "sent",
    failureReason = null,
  }) {
    const context = findContext({ subscriptionId, botId });
    return db.run(
      `INSERT INTO notifications
         (user_id, type, status, subscription_id, bot_id, payload_json, failure_reason, created_at, sent_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), CASE WHEN ? = 'sent' THEN datetime('now') END)`,
      [
        userId || ownerId || "system",
        type,
        status,
        context.subscriptionId,
        context.botRecordId,
        JSON.stringify({ ownerId, guildId, details }),
        failureReason,
        status,
      ],
    );
  }

  listRecent(limit = 10, type = null) {
    return db.all(
      `SELECT n.id, n.created_at AS createdAt, n.type, n.status, n.user_id AS userId,
              n.subscription_id AS subscriptionId, b.discord_client_id AS botId,
              n.payload_json AS payloadJson, n.failure_reason AS failureReason
       FROM notifications n LEFT JOIN bots b ON b.id = n.bot_id
       WHERE ? IS NULL OR n.type = ?
       ORDER BY n.id DESC LIMIT ?`,
      [type || null, type || null, Math.min(Math.max(1, Number(limit) || 10), 200)],
    );
  }

  /** @returns {boolean} whether this kind of notification went out in the last `hours` */
  wasSentWithin(type, hours) {
    return Boolean(
      db.get(
        `SELECT 1 FROM notifications
         WHERE type = ? AND status = 'sent' AND created_at > datetime('now', ? || ' hours') LIMIT 1`,
        [type, `-${Number(hours)}`],
      ),
    );
  }

  clearAll(type = null) {
    return db.run("DELETE FROM notifications WHERE ? IS NULL OR type = ?", [
      type || null,
      type || null,
    ]);
  }
}

export default NotificationRepository;
