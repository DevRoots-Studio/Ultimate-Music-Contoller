import db from "../SQLiteService.js";
import BotRepository from "./BotRepository.js";

const SELECT = `SELECT
  s.id,
  s.owner_user_id AS ownerId,
  s.home_guild_id AS guildId,
  s.guild_name AS guildName,
  s.status,
  s.max_bots AS maxBots,
  s.prefix,
  s.starts_at AS startsAt,
  s.ends_at AS endsAt,
  s.freeze_used AS freezeUsed,
  s.freeze_started_at AS freezeStartedAt,
  s.cancelled_at AS cancelledAt,
  s.created_at AS createdAt,
  s.updated_at AS updatedAt
FROM subscriptions s`;

// Dates are stored as ISO text. datetime() makes both sides the same format, a plain text
// comparison would be wrong on the day itself.
const NOT_ENDED = "datetime(s.ends_at) > datetime('now')";

export class SubscriptionRepository {
  constructor() {
    this.botRepository = new BotRepository();
  }

  create({ id, ownerId, guildId, maxBots, startsAt, endsAt, prefix = "" }) {
    return db.run(
      `INSERT INTO subscriptions
         (id, owner_user_id, home_guild_id, max_bots, starts_at, ends_at, status, prefix, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'active', ?, datetime('now'), datetime('now'))`,
      [id, ownerId, guildId, maxBots, startsAt, endsAt, prefix],
    );
  }

  rememberGuildName(guildId, name) {
    return db.run(
      "UPDATE subscriptions SET guild_name = ? WHERE home_guild_id = ? AND guild_name IS NOT ?",
      [name, guildId, name],
    );
  }

  /** Bots, profiles, admins and notifications go with it; licence and audit history stay. */
  remove(id) {
    return db.transaction(() => {
      for (const bot of this.botRepository.listBySubscriptionId(id)) {
        this.botRepository.remove(bot.botId);
      }
      return db.run("DELETE FROM subscriptions WHERE id = ?", [id]);
    });
  }

  findById(id) {
    return db.get(`${SELECT} WHERE s.id = ?`, [id]);
  }

  findByBotId(botId) {
    return db.get(
      `${SELECT} JOIN bots b ON b.subscription_id = s.id
       WHERE b.discord_client_id = ? OR b.id = ?`,
      [botId, botId],
    );
  }

  /** @param {{ search?: string | null, status?: string | null, limit?: number, offset?: number }} [query] */
  list({ search = null, status = null, limit = 50, offset = 0 } = {}) {
    // Without the characters that LIKE reads as "anything".
    const words = search ? search.replace(/[%_]/g, "") : null;
    return db.all(
      `${SELECT}
       WHERE (? IS NULL OR s.status = ?)
         AND (? IS NULL OR instr(lower(s.id), lower(?)) > 0
           OR s.owner_user_id LIKE ? || '%' OR s.home_guild_id LIKE ? || '%'
           OR EXISTS (SELECT 1 FROM bots b WHERE b.subscription_id = s.id
                      AND b.discord_client_id = ?))
       ORDER BY s.created_at DESC, s.id
       LIMIT ? OFFSET ?`,
      [status, status, words, words, words, words, words, limit, offset],
    );
  }

  listByGuildId(guildId) {
    return db.all(`${SELECT} WHERE s.home_guild_id = ? ORDER BY s.created_at`, [guildId]);
  }

  listByOwnerOrAdmin(userId) {
    return db.all(
      `${SELECT}
       WHERE s.owner_user_id = ?
          OR EXISTS (SELECT 1 FROM subscription_admins a WHERE a.subscription_id = s.id AND a.user_id = ?)
       ORDER BY s.created_at`,
      [userId, userId],
    );
  }

  listActive() {
    return db.all(`${SELECT} WHERE s.status = 'active' AND ${NOT_ENDED}`);
  }

  listExpiring(days) {
    return db.all(
      `${SELECT} WHERE s.status = 'active' AND ${NOT_ENDED}
         AND datetime(s.ends_at) <= datetime('now', ? || ' days')
       ORDER BY s.ends_at`,
      [`+${Number(days)}`],
    );
  }

  listDueForExpiry() {
    return db.all(`${SELECT} WHERE s.status = 'active' AND NOT ${NOT_ENDED}`);
  }

  countByStatus() {
    return db.get(
      `SELECT
         COUNT(*) AS total,
         COALESCE(SUM(status = 'active' AND ${NOT_ENDED}), 0) AS active,
         COALESCE(SUM(status = 'expired' OR (status = 'active' AND NOT ${NOT_ENDED})), 0) AS expired,
         COALESCE(SUM(status = 'frozen'), 0) AS frozen,
         COALESCE(SUM(status = 'cancelled'), 0) AS cancelled,
         COALESCE(SUM(status = 'active' AND ${NOT_ENDED} AND datetime(s.ends_at) <= datetime('now', '+7 days')), 0) AS expiring
       FROM subscriptions s`,
    );
  }

  /** Every bot that should be online: its subscription runs and nobody stopped it. */
  listActiveBots() {
    return db.all(
      `SELECT
         b.discord_client_id AS botId,
         b.id AS recordId,
         b.subscription_id AS subscriptionId,
         s.home_guild_id AS guildId,
         s.ends_at AS endsAt,
         s.prefix,
         s.owner_user_id AS ownerId,
         b.slot_index AS slot,
         b.desired_state AS desiredState
       FROM bots b
       JOIN subscriptions s ON s.id = b.subscription_id
       WHERE s.status = 'active' AND ${NOT_ENDED} AND b.desired_state = 'running'
       ORDER BY s.created_at, b.slot_index`,
    );
  }

  hasAdmin(id, userId) {
    return Boolean(
      db.get("SELECT 1 FROM subscription_admins WHERE subscription_id = ? AND user_id = ?", [
        id,
        userId,
      ]),
    );
  }

  listAdmins(id) {
    return db.all(
      `SELECT user_id AS userId, added_by_user_id AS addedBy, added_at AS addedAt
       FROM subscription_admins WHERE subscription_id = ? ORDER BY added_at, user_id`,
      [id],
    );
  }

  addAdmin(id, userId, addedBy) {
    return db.run(
      `INSERT INTO subscription_admins (subscription_id, user_id, added_at, added_by_user_id)
       VALUES (?, ?, datetime('now'), ?)
       ON CONFLICT (subscription_id, user_id) DO NOTHING`,
      [id, userId, addedBy],
    );
  }

  removeAdmin(id, userId) {
    return db.run("DELETE FROM subscription_admins WHERE subscription_id = ? AND user_id = ?", [
      id,
      userId,
    ]);
  }

  updateEnd(id, endsAt, status) {
    return this._update(id, "ends_at = ?, status = ?", [endsAt, status]);
  }

  updatePrefix(id, prefix) {
    return this._update(id, "prefix = ?", [prefix ?? ""]);
  }

  updateMaxBots(id, maxBots) {
    return this._update(id, "max_bots = ?", [maxBots]);
  }

  /** The new owner stops being listed as an admin. */
  updateOwner(id, ownerId) {
    return db.transaction(() => {
      this.removeAdmin(id, ownerId);
      return this._update(id, "owner_user_id = ?", [ownerId]);
    });
  }

  updateStatus(id, status) {
    return this._update(id, "status = ?", [status]);
  }

  freeze(id, startedAt) {
    return this._update(id, "status = 'frozen', freeze_used = 1, freeze_started_at = ?", [
      startedAt,
    ]);
  }

  unfreeze(id, endDate) {
    return this._update(id, "status = 'active', ends_at = ?, freeze_started_at = NULL", [endDate]);
  }

  cancel(id, cancelledAt, endDate) {
    return this._update(
      id,
      "status = 'cancelled', cancelled_at = ?, ends_at = ?, freeze_started_at = NULL",
      [cancelledAt, endDate],
    );
  }

  restore(id, endDate) {
    return this._update(
      id,
      "status = 'active', ends_at = ?, cancelled_at = NULL, freeze_started_at = NULL",
      [endDate],
    );
  }

  /** @returns {boolean} true the first time this warning is recorded for this end date */
  claimWarning(id, endDate, daysLeft) {
    return (
      db.run(
        `INSERT OR IGNORE INTO subscription_warnings (subscription_id, ends_at, days_left, sent_at)
         VALUES (?, ?, ?, datetime('now'))`,
        [id, endDate, daysLeft],
      ).changes === 1
    );
  }

  _update(id, assignments, values) {
    return db.run(
      `UPDATE subscriptions SET ${assignments}, updated_at = datetime('now') WHERE id = ?`,
      [...values, id],
    );
  }
}

export default SubscriptionRepository;
