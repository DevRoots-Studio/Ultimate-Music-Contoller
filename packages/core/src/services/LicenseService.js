import { randomInt } from "node:crypto";
import LicenseRepository from "../database/repositories/LicenseRepository.js";
import { conflict, invalid, notFound } from "../utils/errors.js";
import { requireBotCount, requireDuration } from "./SubscriptionService.js";

/** Without the characters that look alike: 0 O 1 I L. */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const MAX_USES = 10_000;

const STATUS_MESSAGES = {
  used: "This code has been used up.",
  expired: "This code has expired.",
  disabled: "This code was switched off.",
};

function newCode() {
  const part = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  return `UMC-${part()}-${part()}-${part()}`;
}

/** Codes that people redeem for a new subscription or more time. */
export class LicenseService {
  constructor(core) {
    this.core = core;
    this.repository = new LicenseRepository();
  }

  list() {
    return this.repository.listAll();
  }

  get(code) {
    const license = this.repository.findByCode(code);
    if (!license) throw notFound("That code doesn't exist. Check it for typing mistakes.");
    return license;
  }

  usage(code, limit) {
    return this.repository.listUsageByCode(this.get(code).code, limit);
  }

  history(userId, limit) {
    return this.repository.listUsageByUser(userId, limit);
  }

  /** @param {{ duration: string, maxUses?: number, maxBotsPerUse?: number, note?: string | null, expiresAt?: Date | string | null, by?: string | null }} input */
  create({ duration, maxUses = 1, maxBotsPerUse = 1, note = null, expiresAt = null, by = null }) {
    const uses = Number(maxUses);
    if (!Number.isInteger(uses) || uses < 1 || uses > MAX_USES) {
      throw invalid(`A code can be used between 1 and ${MAX_USES} times.`);
    }
    let end = null;
    if (expiresAt) {
      end = new Date(expiresAt);
      if (Number.isNaN(end.getTime()) || end <= new Date()) {
        throw invalid("The last day to redeem must be in the future.");
      }
    }
    const license = this.repository.create({
      code: newCode(),
      duration: requireDuration(duration),
      maxUses: uses,
      maxBotsPerUse: requireBotCount(maxBotsPerUse),
      note: note ? String(note).trim().slice(0, 200) : null,
      createdBy: by ?? "system",
      expiresAt: end?.toISOString() ?? null,
    });
    this._log("code_generates", "Licence created", license, by, {
      duration: license.duration,
      maxUses: uses,
      maxBotsPerUse: license.maxBotsPerUse,
    });
    return license;
  }

  disable(code, { by = null } = {}) {
    const license = this.repository.disable(this.get(code).code);
    this._log("code_generates", "Licence disabled", license, by);
    return license;
  }

  remove(code, { by = null } = {}) {
    const license = this.repository.remove(this.get(code).code);
    this._log("code_generates", "Licence deleted", license, by);
    return license;
  }

  /** The licence, when this person can still redeem it. */
  check(code, beneficiaryId = null) {
    const license = this.get(code);
    if (license.status !== "active") {
      throw conflict(STATUS_MESSAGES[license.status] ?? "This code can't be used.");
    }
    if (beneficiaryId && this.repository.findUsageByBeneficiary(license.code, beneficiaryId)) {
      throw conflict("This code was already used for that person. Each person can use it once.");
    }
    return license;
  }

  /**
   * Turns a code into a new subscription. The code, the subscription and its bots change together,
   * so a code is never spent for nothing. Bots that don't start are reported and tried again.
   */
  async redeemNew({ code, guildId, ownerId, bots = null, by }) {
    const { subscription, botIds, license, exhausted } = this.core.db.transaction(() => {
      const checked = this.check(code, ownerId);
      const count = bots === null ? checked.maxBotsPerUse : requireBotCount(bots);
      if (count > checked.maxBotsPerUse) {
        throw invalid(`This code gives at most ${checked.maxBotsPerUse} bot(s).`);
      }
      const created = this.core.subscriptions.insert({
        ownerId,
        guildId,
        duration: checked.duration,
        maxBots: checked.maxBotsPerUse,
      });
      const usage = this.repository.consume({
        code: checked.code,
        subscriptionId: created.id,
        actorUserId: by,
        beneficiaryUserId: ownerId,
        operation: "create_subscription",
        change: { newEndsAt: created.endsAt, newMaxBots: created.maxBots },
      });
      return {
        subscription: created,
        botIds: this.core.bots.repository.createFromStock(created.id, count),
        license: checked,
        exhausted: usage.exhausted,
      };
    });
    this._redeemed(license, subscription, by, exhausted, { botIds });
    const { failed } = await this.core.subscriptions._apply(subscription.id);
    void this.core.notifications.subscriptionCreated(subscription, botIds, { by });
    void this.core.tokens.checkStock();
    return { subscription, botIds, failed };
  }

  /**
   * Adds the time of a code to a subscription, and brings it back when it had ended. When the code
   * is for more bots than the subscription has, the limit goes up and the new places are filled.
   */
  async redeemInto({ code, subscriptionId, by }) {
    const { license, exhausted, botIds, before } = this.core.db.transaction(() => {
      const current = this.core.subscriptions.get(subscriptionId);
      const checked = this.check(code, current.ownerId);
      const repository = this.core.subscriptions.repository;
      const cancelled = current.status === "cancelled";
      const next = this.core.subscriptions.extension(
        cancelled ? { ...current, status: "active" } : current,
        checked.duration,
      );
      if (cancelled) repository.restore(current.id, next.endsAt);
      else repository.updateEnd(current.id, next.endsAt, next.status);

      const maxBots = Math.max(current.maxBots, checked.maxBotsPerUse);
      const added = maxBots - current.maxBots;
      if (added > 0) repository.updateMaxBots(current.id, maxBots);
      const usage = this.repository.consume({
        code: checked.code,
        subscriptionId: current.id,
        actorUserId: by,
        beneficiaryUserId: current.ownerId,
        operation: cancelled ? "restore_subscription" : "extend_subscription",
        change: {
          previousEndsAt: current.endsAt,
          newEndsAt: next.endsAt,
          previousMaxBots: current.maxBots,
          newMaxBots: maxBots,
        },
      });
      return {
        before: current,
        license: checked,
        exhausted: usage.exhausted,
        // Time that was paid for isn't refused because the stock is short.
        botIds:
          added > 0 && this.core.tokens.stock().available >= added
            ? this.core.bots.repository.createFromStock(current.id, added)
            : [],
      };
    });
    this._redeemed(license, before, by, exhausted, { botIds });
    const { subscription, failed } = await this.core.subscriptions._apply(subscriptionId);
    void this.core.notifications.extended(subscription, license.duration);
    if (botIds.length > 0) void this.core.notifications.botsAdded(subscription, botIds, { by });
    void this.core.tokens.checkStock();
    return { subscription, botIds, failed };
  }

  _redeemed(license, subscription, by, exhausted, details) {
    this._log("redeems", "Licence redeemed", license, by, {
      subscriptionId: subscription.id,
      ownerId: subscription.ownerId,
      duration: license.duration,
      ...details,
    });
    if (exhausted) void this.core.notifications.licenseUsedUp(license);
  }

  _log(category, action, license, by, details = {}) {
    this.core.audit.log({ category, action, by, details: { code: license.code, ...details } });
  }
}
