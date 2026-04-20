import SQLiteService from "../SQLiteService.js";
import BotRepository from "./BotRepository.js";

export class SubscriptionRepository {
  constructor() {
    this.botRepository = new BotRepository();
  }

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
    if (this._isV2Schema()) {
      return SQLiteService.run(
        `INSERT INTO subscriptions (
          id,
          owner_user_id,
          home_guild_id,
          max_bots,
          starts_at,
          ends_at,
          status,
          prefix,
          created_at,
          updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`,
        [
          id,
          ownerId,
          serverId,
          maxBots,
          startDate,
          endDate,
          this._statusForWrite(status),
          prefix,
        ],
      );
    }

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
      SQLiteService.get(
        `${this._subscriptionSelect("s")}
         FROM subscriptions s
         WHERE s.id = ?`,
        [subscriptionId],
      ) || null
    );
  }

  findByBotId(botId) {
    if (!this._isV2Schema()) {
      return (
        SQLiteService.get(
          `${this._subscriptionSelect("s")}
           FROM subscriptions s
           JOIN bots b ON b.subscription_id = s.id
           WHERE b.bot_id = ?`,
          [botId],
        ) || null
      );
    }

    return (
      SQLiteService.get(
        `${this._subscriptionSelect("s")}
         FROM subscriptions s
         JOIN bots b ON b.subscription_id = s.id
         WHERE b.discord_client_id = ?
            OR b.id = ?`,
        [botId, botId],
      ) || null
    );
  }

  listBotsBySubscriptionId(subscriptionId) {
    return this.botRepository.listBySubscriptionId(subscriptionId);
  }

  hasAdmin(subscriptionId, userId) {
    return !!SQLiteService.get(
      `SELECT 1
       FROM subscription_admins
       WHERE subscription_id = ?
         AND user_id = ?`,
      [subscriptionId, userId],
    );
  }

  listAdmins(subscriptionId) {
    if (!SQLiteService.initialized) {
      return [];
    }

    if (this._isV2Schema()) {
      return SQLiteService.all(
        `SELECT
          subscription_id,
          user_id,
          added_by_user_id AS added_by,
          added_at
         FROM subscription_admins
         WHERE subscription_id = ?
         ORDER BY added_at ASC, user_id ASC`,
        [subscriptionId],
      );
    }

    return SQLiteService.all(
      `SELECT
        subscription_id,
        user_id,
        added_by,
        added_at
       FROM subscription_admins
       WHERE subscription_id = ?
       ORDER BY added_at ASC, user_id ASC`,
      [subscriptionId],
    );
  }

  upsertAdmin(subscriptionId, userId, addedBy) {
    if (this._isV2Schema()) {
      return SQLiteService.run(
        `INSERT OR REPLACE INTO subscription_admins (
          subscription_id,
          user_id,
          added_at,
          added_by_user_id
        ) VALUES (?, ?, datetime('now'), ?)`,
        [subscriptionId, userId, addedBy],
      );
    }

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
    if (this._isV2Schema()) {
      return SQLiteService.all(
        `${this._subscriptionSelect("s")}
         FROM subscriptions s
         WHERE s.home_guild_id = ?`,
        [serverId],
      );
    }

    return SQLiteService.all(
      `${this._subscriptionSelect("s")}
       FROM subscriptions s
       LEFT JOIN bots b ON b.subscription_id = s.id
       WHERE s.server_id = ? OR b.server_id = ?`,
      [serverId, serverId],
    );
  }

  upsertBotAssignment({ subscriptionId, botId, serverId = null }) {
    if (this._isV2Schema()) {
      const stableBotId = this.botRepository.createOrAttachBot({
        subscriptionId,
        botId,
        desiredState: "running",
      });

      return {
        changes: 1,
        stableBotId,
      };
    }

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
    return this.botRepository.deleteByIdentity(botId);
  }

  listByOwnerOrAdmin(userId) {
    if (this._isV2Schema()) {
      return SQLiteService.all(
        `${this._subscriptionSelect("s")}
         FROM subscriptions s
         LEFT JOIN subscription_admins a
           ON a.subscription_id = s.id
          AND a.user_id = ?
         WHERE s.owner_user_id = ?
            OR (a.subscription_id IS NOT NULL AND a.user_id = ?)`,
        [userId, userId, userId],
      );
    }

    return SQLiteService.all(
      `${this._subscriptionSelect("s")}
       FROM subscriptions s
       LEFT JOIN subscription_admins a
         ON a.subscription_id = s.id
        AND a.user_id = ?
       WHERE s.owner_id = ?
          OR (a.subscription_id IS NOT NULL AND a.user_id = ?)`,
      [userId, userId, userId],
    );
  }

  updateEndDateAndStatus(subscriptionId, endDate, status) {
    if (this._isV2Schema()) {
      return SQLiteService.run(
        `UPDATE subscriptions
         SET ends_at = ?,
             status = ?,
             updated_at = datetime('now')
         WHERE id = ?`,
        [endDate, this._statusForWrite(status), subscriptionId],
      );
    }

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

  updateOwner(subscriptionId, ownerId) {
    if (this._isV2Schema()) {
      return SQLiteService.run(
        `UPDATE subscriptions
         SET owner_user_id = ?,
             updated_at = datetime('now')
         WHERE id = ?`,
        [ownerId, subscriptionId],
      );
    }

    return SQLiteService.run(
      `UPDATE subscriptions
       SET owner_id = ?,
           updated_at = datetime('now')
       WHERE id = ?`,
      [ownerId, subscriptionId],
    );
  }

  listBotIds(subscriptionId) {
    return this.listBotsBySubscriptionId(subscriptionId).map((bot) => ({
      bot_id: bot.bot_id,
    }));
  }

  listActiveBots(activeStatus) {
    if (this._isV2Schema()) {
      return SQLiteService.all(
        `SELECT
          b.discord_client_id AS botId,
          b.id AS botRecordId,
          b.subscription_id AS subscriptionId,
          s.home_guild_id AS serverId,
          s.ends_at AS endDate,
          s.prefix AS prefix,
          s.owner_user_id AS ownerId,
          b.slot_index AS slotIndex,
          b.desired_state AS desiredState
         FROM bots b
         JOIN subscriptions s ON b.subscription_id = s.id
         WHERE s.status = ?
           AND s.ends_at > datetime('now')
           AND b.desired_state != 'retired'`,
        [this._statusForWrite(activeStatus)],
      );
    }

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
    if (this._isV2Schema()) {
      return SQLiteService.all(
        `${this._subscriptionSelect()}
         FROM subscriptions
         WHERE status = ?
           AND ends_at > datetime('now')`,
        [this._statusForWrite(activeStatus)],
      );
    }

    return SQLiteService.all(
      `${this._subscriptionSelect()}
       FROM subscriptions
       WHERE status = ?
         AND end_date > datetime('now')`,
      [activeStatus],
    );
  }

  listExpiringSubscriptions(activeStatus, days) {
    if (this._isV2Schema()) {
      return SQLiteService.all(
        `${this._subscriptionSelect()}
         FROM subscriptions
         WHERE status = ?
           AND ends_at BETWEEN datetime('now') AND datetime('now', '+' || ? || ' days')`,
        [this._statusForWrite(activeStatus), days],
      );
    }

    return SQLiteService.all(
      `${this._subscriptionSelect()}
       FROM subscriptions
       WHERE status = ?
         AND end_date BETWEEN datetime('now') AND datetime('now', '+' || ? || ' days')`,
      [activeStatus, days],
    );
  }

  listExpiredSubscriptions(expiredStatus) {
    if (this._isV2Schema()) {
      return SQLiteService.all(
        `${this._subscriptionSelect()}
         FROM subscriptions
         WHERE status = ?
            OR ends_at <= datetime('now')`,
        [this._statusForWrite(expiredStatus)],
      );
    }

    return SQLiteService.all(
      `${this._subscriptionSelect()}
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
      [this._statusForWrite(status), subscriptionId],
    );
  }

  freeze(subscriptionId, status, freezeStartedAt) {
    if (this._isV2Schema()) {
      return SQLiteService.run(
        `UPDATE subscriptions
         SET status = ?,
             freeze_started_at = ?,
             updated_at = datetime('now')
         WHERE id = ?`,
        [this._statusForWrite(status), freezeStartedAt, subscriptionId],
      );
    }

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
    if (this._isV2Schema()) {
      return SQLiteService.run(
        `UPDATE subscriptions
         SET ends_at = ?,
             status = ?,
             freeze_used = 1,
             freeze_started_at = NULL,
             updated_at = datetime('now')
         WHERE id = ?`,
        [endDate, this._statusForWrite(status), subscriptionId],
      );
    }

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
      [this._statusForWrite(status), cancelledAt, subscriptionId],
    );
  }

  restore(subscriptionId, endDate, status) {
    if (this._isV2Schema()) {
      return SQLiteService.run(
        `UPDATE subscriptions
         SET ends_at = ?,
             status = ?,
             cancelled_at = NULL,
             freeze_started_at = NULL,
             updated_at = datetime('now')
         WHERE id = ?`,
        [endDate, this._statusForWrite(status), subscriptionId],
      );
    }

    return SQLiteService.run(
      `UPDATE subscriptions
       SET end_date = ?,
           status = ?,
           cancelled_at = NULL,
           freeze_started_at = NULL,
           updated_at = datetime('now')
       WHERE id = ?`,
      [endDate, status, subscriptionId],
    );
  }

  _isV2Schema() {
    if (!SQLiteService.initialized || !SQLiteService.tableExists("subscriptions")) {
      return false;
    }

    return SQLiteService.getTableSchema("subscriptions").some(
      (column) => column.name === "owner_user_id",
    );
  }

  _subscriptionSelect(alias = "subscriptions") {
    const tableAlias = alias || "subscriptions";
    if (!this._isV2Schema()) {
      return `SELECT ${tableAlias}.*`;
    }

    return `SELECT
      ${tableAlias}.id,
      ${tableAlias}.owner_user_id AS owner_id,
      ${tableAlias}.home_guild_id AS server_id,
      ${tableAlias}.max_bots,
      ${tableAlias}.starts_at AS start_date,
      ${tableAlias}.ends_at AS end_date,
      NULL AS duration,
      CASE
        WHEN ${tableAlias}.status = 'frozen' THEN 'suspended'
        ELSE ${tableAlias}.status
      END AS status,
      ${tableAlias}.prefix,
      ${tableAlias}.freeze_used,
      ${tableAlias}.freeze_started_at,
      ${tableAlias}.cancelled_at,
      ${tableAlias}.created_at,
      ${tableAlias}.updated_at`;
  }

  _statusForWrite(status) {
    if (!this._isV2Schema()) {
      return status;
    }

    return status === "suspended" ? "frozen" : status;
  }
}

export default SubscriptionRepository;
