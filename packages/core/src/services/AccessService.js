import { forbidden, notFound } from "../utils/errors.js";

/** From least to most. */
const LEVELS = ["none", "admin", "owner", "system"];

/**
 * Who may do what. There are three levels:
 * - `admin` of a subscription: see it, run its bots and change how they look.
 * - `owner` of a subscription: also its admins, its freeze and its prefix.
 * - `system` owner: everything, including whatever is worth money (time, places, licences, tokens).
 *
 * Unknown people and unknown subscriptions always get a refusal.
 */
export class AccessService {
  constructor(core) {
    this.core = core;
  }

  isSystemOwner(userId) {
    return Boolean(userId) && this.core.settings.ownerIds.includes(String(userId));
  }

  /** @returns {"none" | "admin" | "owner" | "system"} */
  levelOf(userId, subscription) {
    if (!userId) return "none";
    if (this.isSystemOwner(userId)) return "system";
    if (!subscription) return "none";
    if (subscription.ownerId === String(userId)) return "owner";
    return this.core.subscriptions.repository.hasAdmin(subscription.id, String(userId))
      ? "admin"
      : "none";
  }

  requireSystem(userId) {
    if (!this.isSystemOwner(userId)) throw forbidden("Only system owners can do this.");
  }

  /**
   * @param {string} userId
   * @param {"admin" | "owner" | "system"} level
   * @param {{ subscriptionId?: string, botId?: string }} target
   * @returns the subscription
   */
  require(userId, level, { subscriptionId, botId }) {
    const { repository } = this.core.subscriptions;
    const subscription = subscriptionId
      ? repository.findById(subscriptionId)
      : repository.findByBotId(botId);
    const actual = this.levelOf(userId, subscription);
    if (!subscription) {
      // Someone without access isn't told whether the ID exists.
      if (actual === "system") throw notFound("That subscription no longer exists.");
      throw forbidden("You don't have access to this subscription.");
    }
    if (LEVELS.indexOf(actual) < LEVELS.indexOf(level)) {
      throw forbidden(
        actual === "none"
          ? "You don't have access to this subscription."
          : level === "system"
            ? "Only system owners can do this."
            : "Only the owner of this subscription can do this.",
      );
    }
    return subscription;
  }
}
