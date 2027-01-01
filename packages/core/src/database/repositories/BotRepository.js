import { randomUUID } from "node:crypto";
import db from "../SQLiteService.js";
import { conflict, notFound } from "../../utils/errors.js";

/** What a music bot remembers. These rows have the Discord account as their key. */
const MEMORY_TABLES = ["player_settings", "player_sessions"];

/**
 * A bot row is a place in a subscription. Which Discord account sits in it comes from its token, so
 * `discord_client_id` always equals the `client_id` of that token. Only this class changes either.
 */
const SELECT = `SELECT
  b.discord_client_id AS botId,
  b.id AS recordId,
  b.subscription_id AS subscriptionId,
  b.token_id AS tokenId,
  s.owner_user_id AS ownerId,
  s.home_guild_id AS guildId,
  b.slot_index AS slot,
  b.desired_state AS desiredState,
  b.created_at AS createdAt
FROM bots b
JOIN subscriptions s ON s.id = b.subscription_id`;

class BotRepository {
  listBySubscriptionId(subscriptionId) {
    return db.all(`${SELECT} WHERE b.subscription_id = ? ORDER BY b.slot_index, b.id`, [
      subscriptionId,
    ]);
  }

  listAll() {
    return db.all(`${SELECT} ORDER BY s.created_at, b.slot_index`);
  }

  /** @param {string} identity a Discord client ID or the row's own ID */
  find(identity) {
    if (!identity) return null;
    return db.get(`${SELECT} WHERE b.discord_client_id = ? OR b.id = ?`, [identity, identity]);
  }

  findStableIdByIdentity(identity) {
    return this.find(identity)?.recordId ?? null;
  }

  /**
   * Puts tokens from the stock into a subscription. Checks and changes happen together, so two
   * people who redeem at the same moment never get the same token.
   * @returns {string[]} the Discord client IDs, oldest token first
   */
  createFromStock(subscriptionId, quantity = 1) {
    return db.transaction(() => {
      this._assertRoom(subscriptionId, quantity);
      const tokens = db.all(
        "SELECT id, client_id FROM tokens WHERE state = 'available' ORDER BY added_at, id LIMIT ?",
        [quantity],
      );
      if (tokens.length < quantity) {
        throw conflict(`Not enough bots in stock: ${quantity} needed, ${tokens.length} available.`);
      }
      return tokens.map((token) => {
        this._insert(subscriptionId, token);
        return token.client_id;
      });
    });
  }

  /** Puts one given token into a subscription. */
  createWithToken(subscriptionId, clientId) {
    return db.transaction(() => {
      this._assertRoom(subscriptionId, 1);
      const token = db.get("SELECT id, client_id, state FROM tokens WHERE client_id = ?", [
        clientId,
      ]);
      if (!token) throw notFound(`Bot ${clientId} isn't in the token stock.`);
      if (token.state !== "available") throw conflict(`Token ${clientId} is ${token.state}.`);
      return this._insert(subscriptionId, token);
    });
  }

  /** Moves a bot, with its token and profile, to another subscription. */
  moveTo(identity, subscriptionId) {
    return db.transaction(() => {
      const bot = this._require(identity);
      if (bot.subscriptionId === subscriptionId) return bot;
      this._assertRoom(subscriptionId, 1);
      db.run(
        `UPDATE bots SET subscription_id = ?, slot_index = ?, updated_at = datetime('now')
         WHERE id = ?`,
        [subscriptionId, this._nextSlot(subscriptionId), bot.recordId],
      );
      return this.find(bot.recordId);
    });
  }

  /** Removes a bot and gives its token back to the stock, unless the token is broken. */
  remove(identity) {
    return db.transaction(() => {
      const bot = this.find(identity);
      if (!bot) return { changes: 0 };
      const result = db.run("DELETE FROM bots WHERE id = ?", [bot.recordId]);
      this._release(bot.tokenId);
      this._forget(bot.botId);
      return result;
    });
  }

  /**
   * Puts another token into a bot's place. When that token already runs another bot, the two bots
   * swap accounts. Everything else stays with the place: subscription, look, music settings, queue.
   * @returns {{ recordId: string, previousBotId: string, botId: string }[]} the bots that changed
   */
  bindToken(identity, tokenId) {
    return db.transaction(() => {
      const target = this._require(identity);
      const token = db.get("SELECT id, client_id, state FROM tokens WHERE id = ?", [tokenId]);
      if (!token) throw notFound("Token not found.");
      if (token.id === target.tokenId) return [];

      const other = db.get(`${SELECT} WHERE b.token_id = ?`, [token.id]);
      if (!other && token.state !== "available") {
        throw conflict(`Token ${token.client_id} is ${token.state}.`);
      }

      const changes = [
        {
          recordId: target.recordId,
          previousBotId: target.botId,
          botId: token.client_id,
        },
      ];
      if (other) {
        // Both columns are unique. The first bot steps aside while the second takes its values.
        db.getConnection().pragma("defer_foreign_keys = ON");
        this._setAccount(target.recordId, -1, `moving:${target.recordId}`);
        this._setAccount(other.recordId, target.tokenId, target.botId);
        this._moveMemory(target.botId, `moving:${target.recordId}`);
        this._moveMemory(other.botId, target.botId);
        this._moveMemory(`moving:${target.recordId}`, other.botId);
        changes.push({
          recordId: other.recordId,
          previousBotId: other.botId,
          botId: target.botId,
        });
      } else {
        this._release(target.tokenId);
        this._forget(token.client_id);
        this._moveMemory(target.botId, token.client_id);
      }
      this._setAccount(target.recordId, token.id, token.client_id);
      db.run("UPDATE tokens SET state = 'assigned' WHERE id = ?", [token.id]);
      return changes;
    });
  }

  /** Remembers whether the bot should be online after a restart. */
  setDesiredState(identity, state) {
    return db.run(
      `UPDATE bots SET desired_state = ?, updated_at = datetime('now')
       WHERE discord_client_id = ? OR id = ?`,
      [state, identity, identity],
    );
  }

  _require(identity) {
    const bot = this.find(identity);
    if (!bot) throw notFound(`Bot ${identity} not found.`);
    return bot;
  }

  _assertRoom(subscriptionId, quantity) {
    const row = db.get(
      `SELECT s.max_bots, (SELECT COUNT(*) FROM bots b WHERE b.subscription_id = s.id) AS used
       FROM subscriptions s WHERE s.id = ?`,
      [subscriptionId],
    );
    if (!row) throw notFound("Subscription not found.");
    if (row.used + quantity > row.max_bots) {
      throw conflict(`This subscription is limited to ${row.max_bots} bot(s) and has ${row.used}.`);
    }
  }

  _nextSlot(subscriptionId) {
    return db.get(
      "SELECT COALESCE(MAX(slot_index), 0) + 1 AS slot FROM bots WHERE subscription_id = ?",
      [subscriptionId],
    ).slot;
  }

  _insert(subscriptionId, token) {
    const id = `bot_${randomUUID()}`;
    db.run(
      `INSERT INTO bots
         (id, subscription_id, token_id, discord_client_id, slot_index, desired_state, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'running', datetime('now'), datetime('now'))`,
      [id, subscriptionId, token.id, token.client_id, this._nextSlot(subscriptionId)],
    );
    db.run("UPDATE tokens SET state = 'assigned' WHERE id = ?", [token.id]);
    return id;
  }

  _setAccount(recordId, tokenId, clientId) {
    db.run(
      `UPDATE bots SET token_id = ?, discord_client_id = ?, updated_at = datetime('now')
       WHERE id = ?`,
      [tokenId, clientId, recordId],
    );
  }

  _moveMemory(from, to) {
    for (const table of MEMORY_TABLES) {
      db.run(`UPDATE ${table} SET bot_id = ? WHERE bot_id = ?`, [to, from]);
    }
  }

  _forget(clientId) {
    for (const table of MEMORY_TABLES) {
      db.run(`DELETE FROM ${table} WHERE bot_id = ?`, [clientId]);
    }
  }

  _release(tokenId) {
    db.run("UPDATE tokens SET state = 'available' WHERE id = ? AND state = 'assigned'", [tokenId]);
  }
}

export default BotRepository;
