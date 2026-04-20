import SQLiteService from "../SQLiteService.js";

export class SubscriptionRepository {
  createContainer({
    id,
    ownerId,
    serverId,
    maxBots,
    startDate,
    endDate,
    duration,
    status,
    prefix,
  }) {
    return SQLiteService.run(
      `INSERT INTO subscriptions (
        id,
        owner_id,
        server_id,
        max_bots,
        start_date,
        end_date,
        duration,
        status,
        prefix,
        created_at,
        updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`,
      [id, ownerId, serverId, maxBots, startDate, endDate, duration, status, prefix],
    );
  }

  deleteContainer(subscriptionId) {
    return SQLiteService.run("DELETE FROM subscriptions WHERE id = ?", [
      subscriptionId,
    ]);
  }

  findById(subscriptionId) {
    return (
      SQLiteService.get("SELECT * FROM subscriptions WHERE id = ?", [
        subscriptionId,
      ]) || null
    );
  }

  findByBotId(botId) {
    return (
      SQLiteService.get(
        `SELECT s.* FROM subscriptions s
         JOIN bots b ON b.subscription_id = s.id
         WHERE b.bot_id = ?`,
        [botId],
      ) || null
    );
  }

  listBotsBySubscriptionId(subscriptionId) {
    return SQLiteService.all("SELECT * FROM bots WHERE subscription_id = ?", [
      subscriptionId,
    ]);
  }

  hasAdmin(subscriptionId, userId) {
    return !!SQLiteService.get(
      "SELECT 1 FROM subscription_admins WHERE subscription_id = ? AND user_id = ?",
      [subscriptionId, userId],
    );
  }

  upsertAdmin(subscriptionId, userId, addedBy) {
    return SQLiteService.run(
      `INSERT OR REPLACE INTO subscription_admins (
        subscription_id,
        user_id,
        added_at,
        added_by
      ) VALUES (?, ?, datetime('now'), ?)`,
      [subscriptionId, userId, addedBy],
    );
  }

  deleteAdmin(subscriptionId, userId) {
    return SQLiteService.run(
      "DELETE FROM subscription_admins WHERE subscription_id = ? AND user_id = ?",
      [subscriptionId, userId],
    );
  }

  listByServerId(serverId) {
    return SQLiteService.all(
      `SELECT DISTINCT s.* FROM subscriptions s
       LEFT JOIN bots b ON b.subscription_id = s.id
       WHERE s.server_id = ? OR b.server_id = ?`,
      [serverId, serverId],
    );
  }

  upsertBotAssignment({ subscriptionId, botId, serverId = null }) {
    return SQLiteService.run(
      `INSERT INTO bots (
        bot_id,
        subscription_id,
        server_id,
        created_at,
        updated_at
      ) VALUES (?, ?, ?, datetime('now'), datetime('now'))
      ON CONFLICT(bot_id) DO UPDATE SET
        subscription_id = excluded.subscription_id,
        server_id = COALESCE(excluded.server_id, bots.server_id),
        updated_at = datetime('now')`,
      [botId, subscriptionId, serverId],
    );
  }

  deleteBotById(botId) {
    return SQLiteService.run("DELETE FROM bots WHERE bot_id = ?", [botId]);
  }

  listByOwnerOrAdmin(userId) {
    return SQLiteService.all(
      `SELECT DISTINCT s.* FROM subscriptions s
       LEFT JOIN subscription_admins a
         ON a.subscription_id = s.id
        AND a.user_id = ?
       WHERE s.owner_id = ?
          OR (a.subscription_id IS NOT NULL AND a.user_id = ?)`,
      [userId, userId, userId],
    );
  }

  updateEndDateAndStatus(subscriptionId, endDate, status) {
    return SQLiteService.run(
      `UPDATE subscriptions
       SET end_date = ?,
           status = ?,
           updated_at = datetime('now')
       WHERE id = ?`,
      [endDate, status, subscriptionId],
    );
  }

  updatePrefix(subscriptionId, prefix) {
    return SQLiteService.run(
      `UPDATE subscriptions
       SET prefix = ?,
           updated_at = datetime('now')
       WHERE id = ?`,
      [prefix, subscriptionId],
    );
  }

  updateMaxBots(subscriptionId, maxBots) {
    return SQLiteService.run(
      `UPDATE subscriptions
       SET max_bots = ?,
           updated_at = datetime('now')
       WHERE id = ?`,
      [maxBots, subscriptionId],
    );
  }

  listBotIds(subscriptionId) {
    return SQLiteService.all(
      "SELECT bot_id FROM bots WHERE subscription_id = ?",
      [subscriptionId],
    );
  }

  listActiveBots(activeStatus) {
    return SQLiteService.all(
      `SELECT
        b.bot_id as botId,
        b.subscription_id as subscriptionId,
        COALESCE(b.server_id, s.server_id) as serverId,
        s.end_date as endDate,
        s.prefix as prefix,
        s.owner_id as ownerId
       FROM bots b
       JOIN subscriptions s ON b.subscription_id = s.id
       WHERE s.status = ?
         AND s.end_date > datetime('now')`,
      [activeStatus],
    );
  }

  listActiveSubscriptions(activeStatus) {
    return SQLiteService.all(
      `SELECT *
       FROM subscriptions
       WHERE status = ?
         AND end_date > datetime('now')`,
      [activeStatus],
    );
  }

  listExpiringSubscriptions(activeStatus, days) {
    return SQLiteService.all(
      `SELECT *
       FROM subscriptions
       WHERE status = ?
         AND end_date BETWEEN datetime('now') AND datetime('now', '+' || ? || ' days')`,
      [activeStatus, days],
    );
  }

  listExpiredSubscriptions(expiredStatus) {
    return SQLiteService.all(
      `SELECT *
       FROM subscriptions
       WHERE status = ?
          OR end_date <= datetime('now')`,
      [expiredStatus],
    );
  }

  updateStatus(subscriptionId, status) {
    return SQLiteService.run(
      `UPDATE subscriptions
       SET status = ?,
           updated_at = datetime('now')
       WHERE id = ?`,
      [status, subscriptionId],
    );
  }

  freeze(subscriptionId, status, freezeStartedAt) {
    return SQLiteService.run(
      `UPDATE subscriptions
       SET status = ?,
           freeze_started_at = ?,
           updated_at = datetime('now')
       WHERE id = ?`,
      [status, freezeStartedAt, subscriptionId],
    );
  }

  unfreeze(subscriptionId, endDate, status) {
    return SQLiteService.run(
      `UPDATE subscriptions
       SET end_date = ?,
           status = ?,
           freeze_used = 1,
           freeze_started_at = NULL,
           updated_at = datetime('now')
       WHERE id = ?`,
      [endDate, status, subscriptionId],
    );
  }

  cancel(subscriptionId, status, cancelledAt) {
    return SQLiteService.run(
      `UPDATE subscriptions
       SET status = ?,
           cancelled_at = ?,
           updated_at = datetime('now')
       WHERE id = ?`,
      [status, cancelledAt, subscriptionId],
    );
  }
}

export default SubscriptionRepository;
