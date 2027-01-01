import Config from "../config/config.js";
import SubscriptionRepository from "../database/repositories/SubscriptionRepository.js";
import { conflict, invalid, notFound } from "../utils/errors.js";
import {
  calculateEndDate,
  generateId,
  isExpired,
  isValidDiscordId,
  parseDuration,
  shiftDate,
} from "../utils/helpers.js";
import logger from "../utils/logger.js";

export const MAX_BOTS_LIMIT = 100;
export const MAX_ADMINS = 25;
const MAX_PREFIX_LENGTH = 5;

/** Checks a duration written by a person, for example "1mo". */
export function requireDuration(duration) {
  try {
    parseDuration(duration);
    return String(duration).trim().toLowerCase();
  } catch (error) {
    throw invalid(error.message);
  }
}

export function requireDiscordId(value, what) {
  const id = String(value ?? "").trim();
  if (!isValidDiscordId(id)) throw invalid(`The ${what} must be a Discord ID (17 to 20 digits).`);
  return id;
}

export function requireBotCount(value) {
  const count = Number(value);
  if (!Number.isInteger(count) || count < 1 || count > MAX_BOTS_LIMIT) {
    throw invalid(`The number of bots must be between 1 and ${MAX_BOTS_LIMIT}.`);
  }
  return count;
}

/**
 * A subscription gives a server a number of bots until a date. Every change here ends with the
 * fleet: it starts and stops bots until they match what the database says.
 *
 * Changes return `{ subscription, failed }`, where `failed` lists bots that should run but didn't
 * start. The change itself is kept, the fleet tries those bots again.
 */
export class SubscriptionService {
  constructor(core) {
    this.core = core;
    this.repository = new SubscriptionRepository();
  }

  find(id) {
    return this.repository.findById(String(id ?? "").trim());
  }

  get(id) {
    const subscription = this.find(id);
    if (!subscription) throw notFound("That subscription no longer exists.");
    return subscription;
  }

  list(query) {
    return this.repository.list(query);
  }

  listForUser(userId) {
    return this.repository.listByOwnerOrAdmin(userId);
  }

  /** An active subscription can have reached its end a moment ago. */
  isRunning(subscription) {
    return subscription.status === "active" && !isExpired(subscription.endsAt);
  }

  /** An empty subscription. Bots come from BotService.provision or from a licence. */
  insert({ ownerId, guildId, duration, maxBots }) {
    const now = new Date();
    const id = generateId("sub");
    this.repository.create({
      id,
      ownerId: requireDiscordId(ownerId, "owner"),
      guildId: requireDiscordId(guildId, "server"),
      maxBots: requireBotCount(maxBots),
      startsAt: now.toISOString(),
      endsAt: calculateEndDate(requireDuration(duration), now).toISOString(),
    });
    return this.get(id);
  }

  /** Creates a subscription and fills it with bots from the stock. */
  async create({ ownerId, guildId, duration, maxBots, bots = maxBots, by = null }) {
    const count = Number(bots) === 0 ? 0 : requireBotCount(bots);
    const { subscription, botIds } = this.core.db.transaction(() => {
      const created = this.insert({ ownerId, guildId, duration, maxBots });
      return {
        subscription: created,
        botIds: count ? this.core.bots.repository.createFromStock(created.id, count) : [],
      };
    });
    this._log("Subscription created", subscription, by, { duration, maxBots, botIds });
    const result = await this._apply(subscription.id);
    void this.core.notifications.subscriptionCreated(subscription, botIds, { by });
    void this.core.tokens.checkStock();
    return { ...result, botIds };
  }

  async extend(id, duration, { by = null, notify = true } = {}) {
    const spec = requireDuration(duration);
    const before = this.get(id);
    if (before.status === "cancelled") {
      throw conflict("This subscription was cancelled. Restore it instead.");
    }
    const { endsAt, status } = this.extension(before, spec);
    this.repository.updateEnd(id, endsAt, status);
    const subscription = this.get(id);
    this._log("Subscription extended", subscription, by, {
      duration: spec,
      previousEndsAt: before.endsAt,
      endsAt,
    });
    if (notify) void this.core.notifications.extended(subscription, spec);
    return this._apply(id);
  }

  /** What adding time would lead to. Time that ran out isn't taken from the new time. */
  extension(subscription, duration) {
    const frozen = subscription.status === "frozen";
    const base =
      frozen || !isExpired(subscription.endsAt) ? new Date(subscription.endsAt) : new Date();
    return {
      endsAt: shiftDate(base, duration).toISOString(),
      status: frozen ? "frozen" : "active",
    };
  }

  /** Takes time away. When nothing is left the subscription ends now. */
  async reduce(id, duration, { by = null } = {}) {
    const spec = requireDuration(duration);
    const before = this.get(id);
    if (!["active", "frozen"].includes(before.status)) {
      throw conflict(`This subscription is ${before.status}, so it has no time to reduce.`);
    }
    const reference = before.status === "frozen" ? new Date(before.freezeStartedAt) : new Date();
    const wanted = shiftDate(before.endsAt, spec, -1);
    const ended = wanted <= reference;
    const endsAt = (ended ? new Date() : wanted).toISOString();
    this.repository.updateEnd(id, endsAt, ended ? "expired" : before.status);
    this._log("Subscription reduced", before, by, {
      duration: spec,
      previousEndsAt: before.endsAt,
      endsAt,
    });
    return this._apply(id);
  }

  /** Its name still shows when the bots are off and Discord doesn't tell it any more. */
  rememberServer(guildId, name) {
    this.repository.rememberGuildName(guildId, name);
  }

  /** Stops the clock and the bots. Each subscription can do this once. */
  async freeze(id, { by = null, force = false } = {}) {
    const subscription = this.get(id);
    if (!this.isRunning(subscription)) throw conflict("Only a running subscription can freeze.");
    if (subscription.freezeUsed && !force) {
      throw conflict("This subscription has already been frozen once.");
    }
    this.repository.freeze(id, new Date().toISOString());
    this._log("Subscription frozen", subscription, by);
    void this.core.notifications.frozen(this.get(id));
    return this._apply(id);
  }

  async unfreeze(id, { by = null } = {}) {
    const subscription = this.get(id);
    if (subscription.status !== "frozen") throw conflict("This subscription isn't frozen.");
    const endsAt = this._endWithFrozenTime(subscription);
    this.repository.unfreeze(id, endsAt);
    this._log("Subscription unfrozen", subscription, by, { endsAt });
    void this.core.notifications.unfrozen(this.get(id));
    return this._apply(id);
  }

  async cancel(id, { by = null } = {}) {
    const subscription = this.get(id);
    if (subscription.status === "cancelled") throw conflict("It is already cancelled.");
    this.repository.cancel(id, new Date().toISOString(), this._endWithFrozenTime(subscription));
    this._log("Subscription cancelled", subscription, by);
    void this.core.notifications.cancelled(this.get(id));
    return this._apply(id);
  }

  /** Brings back a cancelled or ended subscription, with new time or with what was left. */
  async restore(id, { duration = null, by = null, notify = true } = {}) {
    const subscription = this.get(id);
    if (!["cancelled", "expired"].includes(subscription.status)) {
      throw conflict(`This subscription is ${subscription.status}, there is nothing to restore.`);
    }
    const spec = duration ? requireDuration(duration) : null;
    if (!spec && isExpired(subscription.endsAt)) {
      throw invalid("No time is left on this subscription. Give a duration to restore it.");
    }
    const endsAt = spec
      ? this.extension({ ...subscription, status: "active" }, spec).endsAt
      : subscription.endsAt;
    this.repository.restore(id, endsAt);
    this._log("Subscription restored", subscription, by, { duration: spec, endsAt });
    if (notify) void this.core.notifications.restored(this.get(id));
    return this._apply(id);
  }

  setMaxBots(id, value, { by = null } = {}) {
    const subscription = this.get(id);
    const maxBots = requireBotCount(value);
    const used = this.core.bots.listBySubscription(id).length;
    if (maxBots < used) {
      throw conflict(`It has ${used} bots. Remove ${used - maxBots} before lowering the limit.`);
    }
    this.repository.updateMaxBots(id, maxBots);
    this._log("Bot limit changed", subscription, by, { from: subscription.maxBots, to: maxBots });
    return this.get(id);
  }

  /** The text before commands in chat. Empty means the commands work without one. */
  setPrefix(id, value, { by = null } = {}) {
    const subscription = this.get(id);
    const prefix = String(value ?? "").trim();
    if (prefix.length > MAX_PREFIX_LENGTH || /[\s@#`<>*_~|\\]/.test(prefix)) {
      throw invalid(
        `A prefix has at most ${MAX_PREFIX_LENGTH} characters, without spaces or @ # \` < > * _ ~ | \\.`,
      );
    }
    this.repository.updatePrefix(id, prefix);
    this.core.fleet.refreshSubscription(id);
    this._log("Prefix changed", subscription, by, { from: subscription.prefix, to: prefix });
    return this.get(id);
  }

  transfer(id, newOwnerId, { by = null } = {}) {
    const subscription = this.get(id);
    const ownerId = requireDiscordId(newOwnerId, "new owner");
    if (ownerId === subscription.ownerId) throw conflict("They already own this subscription.");
    this.repository.updateOwner(id, ownerId);
    this._log("Subscription transferred", subscription, by, {
      from: subscription.ownerId,
      ownerId,
    });
    const updated = this.get(id);
    void this.core.notifications.transferred(updated);
    return updated;
  }

  async remove(id, { by = null } = {}) {
    const subscription = this.get(id);
    const botIds = this.core.bots.listBySubscription(id).map((bot) => bot.botId);
    await Promise.allSettled(botIds.map((botId) => this.core.fleet.stop(botId)));
    this.repository.remove(id);
    this._log("Subscription deleted", subscription, by, { botIds });
    return { subscription, botIds };
  }

  listAdmins(id) {
    this.get(id);
    return this.repository.listAdmins(id);
  }

  addAdmin(id, userId, { by = null } = {}) {
    const subscription = this.get(id);
    const adminId = requireDiscordId(userId, "user");
    if (adminId === subscription.ownerId) throw conflict("They already own this subscription.");
    if (this.repository.listAdmins(id).length >= MAX_ADMINS) {
      throw conflict(`A subscription can have ${MAX_ADMINS} admins.`);
    }
    if (this.repository.addAdmin(id, adminId, by ?? "system").changes === 0) {
      throw conflict("They are already an admin.");
    }
    this._log("Admin added", subscription, by, { userId: adminId });
    return this.repository.listAdmins(id);
  }

  removeAdmin(id, userId, { by = null } = {}) {
    const subscription = this.get(id);
    if (this.repository.removeAdmin(id, String(userId)).changes === 0) {
      throw notFound("They aren't an admin of this subscription.");
    }
    this._log("Admin removed", subscription, by, { userId });
    return this.repository.listAdmins(id);
  }

  /** Ends subscriptions whose time is over and warns the owners of those that end soon. */
  async checkExpiry() {
    for (const { id } of this.repository.listDueForExpiry()) {
      this.repository.updateStatus(id, "expired");
      const subscription = this.get(id);
      this._log("Subscription ended", subscription, null);
      await this._apply(id);
      await this.core.notifications.expired(subscription);
    }
    if (!Config.FEATURES.SEND_EXPIRY_WARNINGS) return;

    // Ascending: someone with 20 hours left gets the 1-day warning and not three at once.
    const days = [...Config.FEATURES.EXPIRY_WARNING_DAYS].sort((a, b) => a - b);
    const seen = new Set();
    for (const [index, limit] of days.entries()) {
      for (const subscription of this.repository.listExpiring(limit)) {
        if (seen.has(subscription.id)) continue;
        seen.add(subscription.id);
        const isNew = this.repository.claimWarning(subscription.id, subscription.endsAt, limit);
        for (const later of days.slice(index + 1)) {
          this.repository.claimWarning(subscription.id, subscription.endsAt, later);
        }
        if (isNew) await this.core.notifications.expiring(subscription);
      }
    }
  }

  /** Frozen time doesn't count, so it is added to the end. */
  _endWithFrozenTime(subscription) {
    if (subscription.status !== "frozen" || !subscription.freezeStartedAt) {
      return subscription.endsAt;
    }
    const frozenFor = Math.max(0, Date.now() - new Date(subscription.freezeStartedAt).getTime());
    return new Date(new Date(subscription.endsAt).getTime() + frozenFor).toISOString();
  }

  async _apply(id) {
    let failed = [];
    try {
      failed = await this.core.fleet.applySubscription(id);
    } catch (error) {
      logger.error(`Bots of ${id} don't match their subscription yet`, "Subscriptions", error);
    }
    return { subscription: this.get(id), failed };
  }

  _log(action, subscription, by, details = {}) {
    this.core.audit.log({
      category: "high",
      action,
      by,
      guildId: subscription.guildId,
      details: { subscriptionId: subscription.id, ownerId: subscription.ownerId, ...details },
    });
  }
}
