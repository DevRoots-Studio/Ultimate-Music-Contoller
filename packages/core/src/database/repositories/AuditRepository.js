import db from "../SQLiteService.js";
import { findContext } from "./context.js";

export class AuditRepository {
  createLog({
    category = null,
    action,
    userId = null,
    guildId = null,
    botId = null,
    details = {},
    status = "success",
  }) {
    const info = details && typeof details === "object" ? { ...details } : {};
    if (guildId) info.guildId ??= guildId;
    const context = findContext({
      botId: botId ?? info.botId,
      subscriptionId: info.subscriptionId ?? info.subId,
      licenseCode: info.code ?? info.licenseCode,
    });
    const [targetType, targetId] = context.botRecordId
      ? ["bot", botId ?? info.botId]
      : context.subscriptionId
        ? ["subscription", context.subscriptionId]
        : context.licenseCode
          ? ["license", context.licenseCode]
          : ["system", null];

    return db.run(
      `INSERT INTO audit_logs
         (actor_user_id, actor_role, category, action, target_type, target_id, subscription_id, bot_id,
          license_code, status, summary, details_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        userId ? null : "system",
        category,
        action,
        targetType,
        targetId,
        context.subscriptionId,
        context.botRecordId,
        context.licenseCode,
        status === "failed" ? "failed" : "success",
        category ? `${category}: ${action}` : action,
        JSON.stringify(info),
        new Date().toISOString(),
      ],
    );
  }

  /** @param {{ limit?: number, before?: number | null, category?: string | null }} [query] */
  list({ limit = 10, before = null, category = null } = {}) {
    return db.all(
      `SELECT a.id, a.created_at AS createdAt, a.category, a.action, a.status,
              a.actor_user_id AS userId, a.target_type AS targetType, a.target_id AS targetId,
              a.subscription_id AS subscriptionId, b.discord_client_id AS botId,
              a.license_code AS licenseCode, a.details_json AS detailsJson
       FROM audit_logs a LEFT JOIN bots b ON b.id = a.bot_id
       WHERE (? IS NULL OR a.category = ?) AND (? IS NULL OR a.id < ?)
       ORDER BY a.id DESC LIMIT ?`,
      [category, category, before, before, Math.min(Math.max(1, Number(limit) || 10), 200)],
    );
  }

  /** Deletes rows older than this many days. */
  prune(days) {
    return db.run(
      "DELETE FROM audit_logs WHERE datetime(created_at) < datetime('now', ? || ' days')",
      [`-${Number(days)}`],
    );
  }

  listLogSettings() {
    return db.all(
      "SELECT category, channel_id AS channelId, is_enabled AS isEnabled FROM log_channel_settings ORDER BY category",
    );
  }

  findLogSetting(category) {
    return db.get(
      "SELECT channel_id AS channelId, is_enabled AS isEnabled FROM log_channel_settings WHERE category = ?",
      [category],
    );
  }

  updateLogChannel(category, channelId, isEnabled = true) {
    return db.run(
      `INSERT INTO log_channel_settings (category, channel_id, is_enabled) VALUES (?, ?, ?)
       ON CONFLICT (category) DO UPDATE SET
         channel_id = excluded.channel_id, is_enabled = excluded.is_enabled`,
      [category, channelId, isEnabled ? 1 : 0],
    );
  }
}

export default AuditRepository;
