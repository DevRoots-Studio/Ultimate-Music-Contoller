import NotificationRepository from "../database/repositories/NotificationRepository.js";
import { formatDuration, formatTimeRemaining, isValidDiscordId } from "../utils/helpers.js";
import logger from "../utils/logger.js";
import {
  card,
  linkButton,
  message,
  plain,
  rows,
  section,
  text,
  thumbnail,
  timestamp,
} from "../ui/kit.js";
import { buildInviteUrl } from "../utils/invite.js";

/** Five rows of five buttons, the most that stays easy to scan. */
const MAX_INVITE_BUTTONS = 25;

const subscriptionLine = (subscription) =>
  `-# Subscription \`${subscription.id}\` · Server \`${subscription.guildId}\``;

/** What the system tells people by direct message. Everything it sends is also recorded. */
export class NotificationService {
  constructor(core) {
    this.core = core;
    this.repository = new NotificationRepository();
  }

  list({ limit = 10, type = null } = {}) {
    return this.repository.listRecent(limit, type).map(({ payloadJson, ...row }) => {
      const payload = JSON.parse(payloadJson ?? "{}");
      return { ...row, guildId: payload.guildId ?? null, details: payload.details ?? null };
    });
  }

  clear({ type = null, by = null } = {}) {
    const cleared = this.repository.clearAll(type).changes;
    this.core.audit.log({
      category: "high",
      action: "Notifications cleared",
      by,
      details: { type, cleared },
    });
    return cleared;
  }

  subscriptionCreated(subscription, botIds, { by = null } = {}) {
    const recipients = [...new Set([subscription.ownerId, by].filter(isValidDiscordId))];
    return this._each(recipients, "SUBSCRIPTION_CREATED", subscription, { botIds }, async () => [
      text(
        "## Your music bots are ready",
        `Active until ${timestamp(subscription.endsAt, "D")}. Invite each bot to your server, join a voice channel and use \`/play\`.`,
      ),
      ...(await this._invites(subscription, botIds)),
      text(subscriptionLine(subscription)),
    ]);
  }

  botsAdded(subscription, botIds, { by = null } = {}) {
    const recipients = [...new Set([subscription.ownerId, by].filter(isValidDiscordId))];
    return this._each(recipients, "BOT_INVITES_READY", subscription, { botIds }, async () => [
      text(
        `## ${botIds.length === 1 ? "A bot was" : `${botIds.length} bots were`} added`,
        "Invite each one to your server to use it.",
      ),
      ...(await this._invites(subscription, botIds)),
      text(subscriptionLine(subscription)),
    ]);
  }

  botRemoved(subscription, bot) {
    return this._owner("BOT_REMOVED", subscription, "muted", [
      text(
        "## A bot was removed",
        `**${plain(bot.name)}** is no longer part of your subscription and has stopped.`,
      ),
    ]);
  }

  extended(subscription, duration) {
    return this._owner("SUBSCRIPTION_EXTENDED", subscription, "success", [
      text(
        `## ${formatDuration(duration)} added`,
        subscription.status === "frozen"
          ? "The time is yours as soon as you unfreeze the subscription."
          : `Your bots now run until ${timestamp(subscription.endsAt, "D")}.`,
      ),
    ]);
  }

  expiring(subscription) {
    return this._owner("SUBSCRIPTION_EXPIRING", subscription, "warning", [
      text(
        `## ${formatTimeRemaining(subscription.endsAt)} left`,
        `Your bots stop ${timestamp(subscription.endsAt, "R")}. Redeem a code with \`/redeem\` to keep them.`,
      ),
    ]);
  }

  expired(subscription) {
    return this._owner("SUBSCRIPTION_EXPIRED", subscription, "danger", [
      text(
        "## Your subscription has ended",
        "The bots have stopped. Their names, pictures and settings are kept: redeem a code with `/redeem` and they continue where they were.",
      ),
    ]);
  }

  frozen(subscription) {
    return this._owner("SUBSCRIPTION_FROZEN", subscription, "info", [
      text(
        "## Your subscription is frozen",
        "The bots have stopped and the remaining time waits for you. Unfreeze it from `/dashboard`.",
      ),
    ]);
  }

  unfrozen(subscription) {
    return this._owner("SUBSCRIPTION_UNFROZEN", subscription, "success", [
      text(
        "## Your subscription continues",
        `The bots are starting. The new end date is ${timestamp(subscription.endsAt, "D")}.`,
      ),
    ]);
  }

  cancelled(subscription) {
    return this._owner("SUBSCRIPTION_CANCELLED", subscription, "danger", [
      text(
        "## Your subscription was cancelled",
        "The bots have stopped. If you didn't expect this, contact the people you bought it from.",
      ),
    ]);
  }

  restored(subscription) {
    return this._owner("SUBSCRIPTION_RESTORED", subscription, "success", [
      text(
        "## Your subscription is back",
        `The bots are starting and run until ${timestamp(subscription.endsAt, "D")}.`,
      ),
    ]);
  }

  transferred(subscription) {
    return this._owner("SUBSCRIPTION_TRANSFERRED", subscription, "info", [
      text(
        "## A subscription is now yours",
        `It runs until ${timestamp(subscription.endsAt, "D")}. Manage it with \`/dashboard\`.`,
      ),
    ]);
  }

  licenseUsedUp(license) {
    return this._each([license.createdBy], "CODE_EXHAUSTED", null, { code: license.code }, () => [
      text(
        "## A licence code is used up",
        `\`${license.code}\` was used ${license.maxUses} time(s), its maximum.`,
      ),
    ]);
  }

  /** At most once a day, so a known problem doesn't become noise. */
  async stockLow(available) {
    if (this.repository.wasSentWithin("STOCK_LOW", 24)) return;
    await this._each(this.core.settings.ownerIds, "STOCK_LOW", null, { available }, () => [
      text(
        "## The token stock is low",
        `${available} token(s) left. New subscriptions can't get a bot when it is empty.`,
      ),
    ]);
  }

  tokensBroken(tokens) {
    const names = tokens.map((token) => `<@${token.clientId}>`).join(", ");
    return this._each(
      this.core.settings.ownerIds,
      "TOKEN_BROKEN",
      null,
      { clientIds: tokens.map((token) => token.clientId) },
      () => [
        text(
          `## Discord refuses ${tokens.length === 1 ? "a token" : `${tokens.length} tokens`}`,
          `${names}\nReset each token in the Discord developer portal, then store the new one with \`/system\` → Tokens.`,
        ),
      ],
    );
  }

  async _invites(subscription, botIds) {
    const bots = await Promise.all(botIds.map((botId) => this.core.bots.describe(botId)));
    const lines = bots.map((bot) => `- **${plain(bot.name)}** \`${bot.botId}\``);
    const picture = bots.length === 1 ? thumbnail(bots[0].avatarUrl, bots[0].name) : undefined;
    return [
      section([lines.join("\n")], picture),
      ...rows(
        bots.slice(0, MAX_INVITE_BUTTONS).map((bot) =>
          linkButton({
            url: buildInviteUrl({ botId: bot.botId, guildId: subscription.guildId }),
            label: `Invite ${bot.name}`,
          }),
        ),
      ),
      bots.length > MAX_INVITE_BUTTONS && text("The other invites are in `/dashboard`."),
    ];
  }

  _owner(type, subscription, tone, components) {
    return this._each(
      [subscription.ownerId],
      type,
      subscription,
      null,
      () => [...components, text(subscriptionLine(subscription))],
      tone,
    );
  }

  /** Sends to everyone at once and records each result. It never throws. */
  async _each(recipients, type, subscription, details, build, tone = "brand") {
    try {
      const payload = message(card(tone, ...(await build())));
      await Promise.all(
        recipients.filter(Boolean).map(async (userId) => {
          const { sent, reason } = await this.core.discord.sendToUser(userId, payload);
          this.repository.create({
            type,
            userId,
            ownerId: subscription?.ownerId ?? null,
            subscriptionId: subscription?.id ?? null,
            guildId: subscription?.guildId ?? null,
            details,
            status: sent ? "sent" : "failed",
            failureReason: sent ? null : reason,
          });
        }),
      );
    } catch (error) {
      logger.error(`Notification ${type} failed`, "Notifications", error);
    }
  }
}
