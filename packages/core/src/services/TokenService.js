import TokenRepository from "../database/repositories/TokenRepository.js";
import SecretManager from "../security/SecretManager.js";
import { conflict, invalid, notFound } from "../utils/errors.js";
import { mapLimit } from "../utils/helpers.js";
import logger from "../utils/logger.js";

const LOW_STOCK = 3;
const TOKEN_FORM = /^[\w-]{20,}\.[\w-]{5,}\.[\w-]{25,}$/;
/** Discord allows few of these requests, and a token rarely breaks. */
const CHECKS_AT_ONCE = 3;

export const TOKEN_FILTERS = ["all", "available", "used", "invalid"];
/** The states someone can choose. The others follow from what happens. */
export const MANUAL_STATES = ["available", "disabled", "broken", "revoked"];

/** The stock of Discord bot accounts. Tokens are encrypted and never leave through this class. */
export class TokenService {
  constructor(core) {
    this.core = core;
    this.repository = new TokenRepository();
  }

  get(selector) {
    const token = this.repository.find(selector);
    if (!token) throw notFound("That token isn't in the stock.");
    return token;
  }

  list(filter = "all") {
    return this.repository.list(filter);
  }

  stock() {
    const counts = Object.fromEntries(
      this.repository.countByState().map(({ state, count }) => [state, count]),
    );
    return {
      total: Object.values(counts).reduce((sum, count) => sum + count, 0),
      available: counts.available ?? 0,
      assigned: counts.assigned ?? 0,
      invalid: (counts.broken ?? 0) + (counts.disabled ?? 0) + (counts.revoked ?? 0),
    };
  }

  /**
   * Checks a token with Discord and stores it. A token of a known bot renews that bot's secret.
   * @returns {Promise<{ token: object, identity: object, renewed: boolean, warnings: string[] }>}
   */
  async add(secret, { by = null, notes = null } = {}) {
    const { clean, identity } = await this._identify(secret);
    const known = this.repository.findByClientId(identity.id);
    const token = this.repository.save({
      clientId: identity.id,
      payload: SecretManager.buildTokenSecretPayload(clean),
      addedBy: by,
      notes: notes ? String(notes).trim().slice(0, 200) : null,
    });
    this._log(known ? "Token renewed" : "Token added", token, by, { name: identity.name });
    if (token.botId) await this._restart(token.botId);
    return { token, identity, renewed: Boolean(known), warnings: this._warnings(identity) };
  }

  /** Stores several tokens, one per line. One wrong token doesn't stop the others. */
  async addMany(text, { by = null } = {}) {
    const secrets = [
      ...new Set(
        String(text ?? "")
          .split(/[\s,;]+/)
          .filter(Boolean),
      ),
    ];
    if (secrets.length === 0) throw invalid("Give at least one token.");
    if (secrets.length > 50) throw invalid("At most 50 tokens at a time.");
    const results = await mapLimit(secrets, CHECKS_AT_ONCE, (secret) => this.add(secret, { by }));
    return results.map((result, index) =>
      result.status === "fulfilled"
        ? { ok: true, ...result.value }
        : { ok: false, position: index + 1, message: result.reason.message },
    );
  }

  /** Renews the secret of one account, after it was reset in the developer portal. */
  async replaceSecret(selector, secret, { by = null } = {}) {
    const token = this.get(selector);
    const { clean, identity } = await this._identify(secret);
    if (identity.id !== token.clientId) {
      throw conflict(
        `That token belongs to ${identity.name} (${identity.id}). To use another account for a bot, add its token first and then replace the bot's account.`,
      );
    }
    return this.add(clean, { by });
  }

  remove(selector, { by = null } = {}) {
    const token = this.repository.remove(this.get(selector).id);
    this._log("Token deleted", token, by);
    return token;
  }

  /** Switches a token off or on. A bot that uses a switched-off token stops. */
  async setState(selector, state, { by = null } = {}) {
    if (!MANUAL_STATES.includes(state)) throw invalid("Unknown token state.");
    const token = this.get(selector);
    const next = state === "available" && token.botId ? "assigned" : state;
    const updated = this.repository.setState(token.id, next);
    this._log("Token state changed", token, by, { from: token.state, to: next });
    if (token.botId) {
      if (next === "assigned") await this._restart(token.botId);
      else await this.core.fleet.stop(token.botId);
    }
    return updated;
  }

  /** The secret of a bot that may run. Only the fleet and the emoji service ask for it. */
  secretFor(botId) {
    const token = this.repository.findByBotId(botId);
    if (!token) throw notFound("This bot has no token.");
    if (token.state !== "assigned") throw conflict(`The token of this bot is ${token.state}.`);
    const row = this.repository.findSecretByBotId(botId);
    return SecretManager.decryptTokenSecret(row.encryptedToken, row.tokenKeyVersion);
  }

  /** The fleet calls this when Discord refuses a login. */
  reportRefused(botId) {
    const token = this.repository.findByBotId(botId);
    if (!token || token.state === "broken") return;
    this.repository.markBroken(token.id, "Discord refused the login");
    this._log("Token refused by Discord", token, null, {}, "failed");
    void this.core.notifications.tokensBroken([token]);
  }

  /** Asks Discord about every token that should work. */
  async checkAll({ by = null } = {}) {
    const rows = this.repository.listTestable();
    const broken = [];
    let unreachable = 0;
    await mapLimit(rows, CHECKS_AT_ONCE, async (row) => {
      let secret;
      try {
        secret = SecretManager.decryptTokenSecret(row.encryptedToken, row.tokenKeyVersion);
      } catch (error) {
        // The wrong key makes every row unreadable. That says nothing about the tokens.
        unreachable += 1;
        logger.error(`Token of ${row.clientId} can't be decrypted: ${error.message}`, "Tokens");
        return;
      }
      try {
        const identity = await this.core.discord.identify(secret);
        if (identity?.id === row.clientId) {
          this.repository.markValidated(row.id);
        } else {
          this.repository.markBroken(row.id, "Discord refused the token");
          broken.push(row);
        }
      } catch {
        unreachable += 1;
      }
    });
    if (broken.length > 0) {
      for (const row of broken) this._log("Token refused by Discord", row, by, {}, "failed");
      void this.core.notifications.tokensBroken(broken);
    }
    await this.checkStock();
    return { checked: rows.length, broken: broken.length, unreachable };
  }

  async checkStock() {
    const { total, available } = this.stock();
    if (total > 0 && available < LOW_STOCK) await this.core.notifications.stockLow(available);
  }

  /** Encrypts everything with the current key. Run it after the key version changed. */
  rotateKeys() {
    const current = SecretManager.getCurrentTokenKeyVersion();
    let rotated = 0;
    let failed = 0;
    for (const row of this.repository.listSecrets()) {
      if (row.tokenKeyVersion === current) continue;
      try {
        const secret = SecretManager.decryptTokenSecret(row.encryptedToken, row.tokenKeyVersion);
        this.repository.replaceEncryptedPayload(
          row.id,
          SecretManager.buildTokenSecretPayload(secret),
        );
        rotated += 1;
      } catch (error) {
        failed += 1;
        logger.error(`Token of ${row.clientId} keeps its old key: ${error.message}`, "Tokens");
      }
    }
    if (rotated || failed) {
      this.core.audit.log({
        category: "tokens",
        action: "Token encryption key rotated",
        details: { rotated, failed, version: current },
        status: failed ? "failed" : "success",
      });
    }
    return { rotated, failed };
  }

  async _identify(secret) {
    const clean = String(secret ?? "")
      .trim()
      .replace(/^Bot\s+/i, "")
      .replace(/^["']|["']$/g, "");
    if (!TOKEN_FORM.test(clean)) throw invalid("That doesn't look like a bot token.");
    const identity = await this.core.discord.identify(clean);
    if (!identity) throw invalid("Discord refuses this token. Copy it again, or reset it.");
    return { clean, identity };
  }

  _warnings(identity) {
    return identity.intents.messageContent
      ? []
      : [
          `${identity.name} lacks the "Message Content" intent, so it only answers slash commands. Switch it on under Bot in the developer portal.`,
        ];
  }

  async _restart(botId) {
    try {
      const bot = this.core.bots.get(botId);
      await this.core.fleet.applySubscription(bot.subscriptionId);
      if (this.core.fleet.isRunning(botId)) await this.core.fleet.restart(botId);
    } catch (error) {
      logger.warn(`Bot ${botId} didn't restart: ${error.message}`, "Tokens");
    }
  }

  _log(action, token, by, details = {}, status = "success") {
    this.core.audit.log({
      category: "tokens",
      action,
      by,
      botId: token.botId ?? null,
      details: { clientId: token.clientId, ...details },
      status,
    });
  }
}
