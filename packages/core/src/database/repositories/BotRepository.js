import SQLiteService from "../SQLiteService.js";

export class BotRepository {
  isV2Schema() {
    if (!SQLiteService.initialized || !SQLiteService.tableExists("bots")) {
      return false;
    }

    return this._hasColumn("bots", "discord_client_id");
  }

  listBySubscriptionId(subscriptionId) {
    if (!SQLiteService.initialized) {
      return [];
    }

    if (!this.isV2Schema()) {
      return SQLiteService.all(
        `SELECT
          bot_id,
          bot_id AS bot_record_id,
          subscription_id,
          token_id,
          server_id,
          1 AS slot_index,
          'running' AS desired_state,
          created_at,
          updated_at
         FROM bots
         WHERE subscription_id = ?
         ORDER BY created_at ASC, bot_id ASC`,
        [subscriptionId],
      );
    }

    return SQLiteService.all(
      `SELECT
        b.discord_client_id AS bot_id,
        b.id AS bot_record_id,
        b.subscription_id,
        b.token_id,
        s.home_guild_id AS server_id,
        b.slot_index,
        b.desired_state,
        b.created_at,
        b.updated_at
       FROM bots b
       JOIN subscriptions s ON s.id = b.subscription_id
       WHERE b.subscription_id = ?
       ORDER BY b.slot_index ASC, b.created_at ASC, b.id ASC`,
      [subscriptionId],
    );
  }

  findStableIdByIdentity(botIdentity) {
    if (!SQLiteService.initialized || !botIdentity) {
      return null;
    }

    if (!this.isV2Schema()) {
      return String(botIdentity);
    }

    const row = SQLiteService.get(
      `SELECT id
       FROM bots
       WHERE id = ?
          OR discord_client_id = ?`,
      [botIdentity, botIdentity],
    );

    return row?.id || null;
  }

  deleteByIdentity(botIdentity) {
    if (!SQLiteService.initialized || !botIdentity) {
      return { changes: 0 };
    }

    if (!this.isV2Schema()) {
      return SQLiteService.run("DELETE FROM bots WHERE bot_id = ?", [botIdentity]);
    }

    return SQLiteService.run(
      `DELETE FROM bots
       WHERE id = ?
          OR discord_client_id = ?`,
      [botIdentity, botIdentity],
    );
  }

  createOrAttachBot({
    subscriptionId,
    botId,
    desiredState = "running",
  }) {
    if (!SQLiteService.initialized) {
      throw new Error("SQLite not initialized.");
    }

    if (!this.isV2Schema()) {
      throw new Error("createOrAttachBot is only available in the v2 schema.");
    }

    const existingBot = SQLiteService.get(
      `SELECT id, subscription_id, slot_index
       FROM bots
       WHERE discord_client_id = ?
          OR id = ?`,
      [botId, botId],
    );

    if (existingBot) {
      SQLiteService.run(
        `UPDATE bots
         SET subscription_id = ?,
             desired_state = ?,
             updated_at = datetime('now')
         WHERE id = ?`,
        [subscriptionId, desiredState, existingBot.id],
      );
      return existingBot.id;
    }

    const tokenRow = SQLiteService.get(
      `SELECT id
       FROM tokens
       WHERE client_id = ?`,
      [botId],
    );
    if (!tokenRow?.id) {
      throw new Error(`Token row not found for bot identity ${botId}`);
    }

    const nextSlotRow = SQLiteService.get(
      `SELECT COALESCE(MAX(slot_index), 0) + 1 AS next_slot
       FROM bots
       WHERE subscription_id = ?`,
      [subscriptionId],
    );
    const slotIndex = Number(nextSlotRow?.next_slot || 1);
    const stableBotId = `${subscriptionId}::slot:${slotIndex}`;

    SQLiteService.run(
      `INSERT INTO bots (
         id,
         subscription_id,
         token_id,
         discord_client_id,
         slot_index,
         desired_state,
         created_at,
         updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`,
      [
        stableBotId,
        subscriptionId,
        tokenRow.id,
        botId,
        slotIndex,
        desiredState,
      ],
    );

    return stableBotId;
  }

  _hasColumn(tableName, columnName) {
    return SQLiteService.getTableSchema(tableName).some(
      (column) => column.name === columnName,
    );
  }
}

export default BotRepository;
