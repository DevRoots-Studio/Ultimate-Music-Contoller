import BotRepository from "../database/repositories/BotRepository.js";
import ProfileRepository, { PROFILE_FIELDS } from "../database/repositories/ProfileRepository.js";
import { conflict, invalid, notFound } from "../utils/errors.js";
import { isValidDiscordId } from "../utils/helpers.js";
import { buildInviteUrl } from "../utils/invite.js";
import { requireBotCount } from "./SubscriptionService.js";

export const ACTIVITY_TYPES = ["PLAYING", "LISTENING", "WATCHING", "COMPETING", "CUSTOM"];

const TEXT_LIMITS = { name: 32, statusText: 128, activity: 128 };
const URL_FIELDS = ["avatarUrl", "bannerUrl", "controlPanelImageUrl"];

/** Checks and cleans profile fields. An empty value clears a field. */
export function cleanProfile(input) {
  const profile = {};
  for (const [field, raw] of Object.entries(input)) {
    if (!PROFILE_FIELDS.includes(field)) throw invalid(`Unknown profile field: ${field}`);
    if (raw === undefined) continue;
    const value = String(raw ?? "").trim() || null;
    if (value && TEXT_LIMITS[field] && value.length > TEXT_LIMITS[field]) {
      throw invalid(`This text can have at most ${TEXT_LIMITS[field]} characters.`);
    }
    if (field === "name" && value && value.length < 2) {
      throw invalid("A bot name needs at least 2 characters.");
    }
    if (value && URL_FIELDS.includes(field) && !URL.canParse(value)) {
      throw invalid("That isn't a link to a picture.");
    }
    if (value && URL_FIELDS.includes(field) && new URL(value).protocol !== "https:") {
      throw invalid("The link to the picture must start with https://.");
    }
    if (value && field === "permChannelId" && !isValidDiscordId(value)) {
      throw invalid("That isn't a voice channel ID.");
    }
    if (value && field === "activityType" && !ACTIVITY_TYPES.includes(value)) {
      throw invalid(`The activity type must be one of: ${ACTIVITY_TYPES.join(", ")}.`);
    }
    profile[field] = value;
  }
  return profile;
}

/** The music bots: which there are, where they belong, how they look and whether they run. */
export class BotService {
  constructor(core) {
    this.core = core;
    this.repository = new BotRepository();
    this.profiles = new ProfileRepository();
  }

  get(botId) {
    const bot = this.repository.find(botId);
    if (!bot) throw notFound("That bot no longer exists.");
    return bot;
  }

  listBySubscription(subscriptionId) {
    return this.repository.listBySubscriptionId(subscriptionId);
  }

  listAll() {
    return this.repository.listAll();
  }

  /** A bot with everything a person wants to see: name, picture, whether it plays. */
  async describe(botId) {
    const bot = this.get(botId);
    const runtime = this.core.fleet.statusOf(bot.botId);
    const profile = this.profiles.getByBotId(bot.botId);
    const identity = runtime?.name ? null : await this.core.discord.user(bot.botId);
    return {
      ...bot,
      name: runtime?.name ?? identity?.name ?? profile?.name ?? `Bot ${bot.slot}`,
      avatarUrl: runtime?.avatarUrl ?? identity?.avatarUrl ?? profile?.avatarUrl ?? null,
      profile,
      online: Boolean(runtime?.online),
      runtime,
      inviteUrl: buildInviteUrl({ botId: bot.botId, guildId: bot.guildId }),
    };
  }

  describeAll(bots) {
    return Promise.all(bots.map((bot) => this.describe(bot.botId)));
  }

  /** Adds bots from the stock to a subscription. */
  async provision(subscriptionId, quantity = 1, { by = null, notify = true } = {}) {
    const subscription = this.core.subscriptions.get(subscriptionId);
    const botIds = this.repository.createFromStock(subscriptionId, requireBotCount(quantity));
    this._log("Bots added", { guildId: subscription.guildId }, by, { subscriptionId, botIds });
    const failed = await this.core.fleet.applySubscription(subscriptionId);
    if (notify) void this.core.notifications.botsAdded(subscription, botIds, { by });
    void this.core.tokens.checkStock();
    return { botIds, failed };
  }

  /** Stops a bot, forgets its settings and puts its token back in stock. */
  async remove(botId, { by = null } = {}) {
    const bot = await this.describe(botId);
    const subscription = this.core.subscriptions.get(bot.subscriptionId);
    await this.core.fleet.stop(bot.botId);
    this.repository.remove(bot.botId);
    this._log("Bot removed", bot, by, { subscriptionId: subscription.id, name: bot.name });
    void this.core.notifications.botRemoved(subscription, bot);
    return bot;
  }

  /** Moves a bot to another subscription. Whoever asks needs access to both. */
  async move(botId, subscriptionId, { by = null } = {}) {
    const bot = this.get(botId);
    if (bot.subscriptionId === subscriptionId) throw conflict("The bot is already there.");
    const target = this.core.subscriptions.get(subscriptionId);
    await this.core.fleet.stop(bot.botId);
    this.repository.moveTo(bot.botId, subscriptionId);
    this._log("Bot moved", { ...bot, guildId: target.guildId }, by, {
      from: bot.subscriptionId,
      to: subscriptionId,
    });
    const failed = await this.core.fleet.applySubscription(subscriptionId);
    return { bot: this.get(bot.recordId), failed };
  }

  /**
   * Gives a bot's place to another account from the stock, or swaps two bots. The place keeps its
   * name, picture and settings.
   */
  async replaceAccount(botId, tokenSelector, { by = null } = {}) {
    const bot = this.get(botId);
    const token = this.core.tokens.get(tokenSelector);
    const other = token.botId ? this.repository.find(token.botId) : null;
    if (other?.recordId === bot.recordId) throw conflict("This bot already uses that token.");
    const affected = [bot, other].filter(Boolean);
    await Promise.all(affected.map((entry) => this.core.fleet.stop(entry.botId)));
    const changes = this.repository.bindToken(bot.recordId, token.id);
    this._log("Bot account replaced", bot, by, { changes });
    const failed = [];
    for (const id of new Set(affected.map((entry) => entry.subscriptionId))) {
      failed.push(...(await this.core.fleet.applySubscription(id)));
    }
    return { changes, failed };
  }

  async start(botId, { by = null } = {}) {
    const bot = this.get(botId);
    this._requireRunnable(bot);
    this.repository.setDesiredState(bot.recordId, "running");
    this._log("Bot started", bot, by, {}, "start_working");
    await this.core.fleet.start(bot.botId);
    return this.describe(bot.botId);
  }

  /** The bot stays off until someone starts it, also after a restart of the system. */
  async stop(botId, { by = null } = {}) {
    const bot = this.get(botId);
    this.repository.setDesiredState(bot.recordId, "stopped");
    this._log("Bot stopped", bot, by, {}, "start_working");
    await this.core.fleet.stop(bot.botId);
    return this.describe(bot.botId);
  }

  async restart(botId, { by = null } = {}) {
    const bot = this.get(botId);
    this._requireRunnable(bot);
    this.repository.setDesiredState(bot.recordId, "running");
    this._log("Bot restarted", bot, by, {}, "start_working");
    await this.core.fleet.restart(bot.botId);
    return this.describe(bot.botId);
  }

  /**
   * @param {"start" | "stop" | "restart"} action
   * @returns {Promise<{ done: number, failed: { botId: string, message: string }[] }>}
   */
  async forAll(subscriptionId, action, { by = null } = {}) {
    const subscription = this.core.subscriptions.get(subscriptionId);
    if (action !== "stop" && !this.core.subscriptions.isRunning(subscription)) {
      throw conflict(`This subscription is ${subscription.status}, so its bots can't run.`);
    }
    const bots = this.listBySubscription(subscriptionId);
    const results = await Promise.allSettled(bots.map((bot) => this[action](bot.botId, { by })));
    const failed = results.flatMap((result, index) =>
      result.status === "rejected"
        ? [{ botId: bots[index].botId, message: result.reason.message }]
        : [],
    );
    return { done: bots.length - failed.length, failed };
  }

  /** What the bot plays and which voice channels it sees, or null while it is offline. */
  remote(botId) {
    return this.core.fleet.remote(this.get(botId).botId);
  }

  /** Controls the music from outside Discord. */
  async control(botId, input, { by = null } = {}) {
    const bot = this.get(botId);
    const state = await this.core.fleet.control(bot.botId, input, by);
    this.core.audit.relay({
      ...{ category: "uses", action: `Remote control: ${input.action}` },
      ...{ userId: by, botId: bot.botId, guildId: bot.guildId },
    });
    return state;
  }

  getProfile(botId) {
    return this.profiles.getByBotId(this.get(botId).recordId);
  }

  /** Saves how a bot looks and shows it at once when the bot runs. */
  async updateProfile(botId, fields, { by = null } = {}) {
    const bot = this.get(botId);
    const profile = this.profiles.patch(bot.recordId, cleanProfile(fields));
    this._log("Profile changed", bot, by, { fields: Object.keys(fields) }, "profiles");
    const warnings = await this.core.fleet.applyProfile(bot.botId, Object.keys(fields));
    return { profile, warnings };
  }

  /** Replaces links that end soon with lasting ones of the same pictures. */
  keepPictures(botId, urls) {
    this.profiles.patch(this.get(botId).recordId, urls);
  }

  /** Gives every bot of a subscription the same look. */
  async copyProfile(sourceBotId, fields, { by = null } = {}) {
    const source = this.get(sourceBotId);
    const profile = this.getProfile(source.botId) ?? {};
    const values = Object.fromEntries(fields.map((field) => [field, profile[field] ?? null]));
    const targets = this.listBySubscription(source.subscriptionId).filter(
      (bot) => bot.recordId !== source.recordId,
    );
    const warnings = [];
    for (const bot of targets) {
      warnings.push(...(await this.updateProfile(bot.botId, values, { by })).warnings);
    }
    return { updated: targets.length, warnings };
  }

  _requireRunnable(bot) {
    const subscription = this.core.subscriptions.get(bot.subscriptionId);
    if (!this.core.subscriptions.isRunning(subscription)) {
      const status = subscription.status === "active" ? "expired" : subscription.status;
      throw conflict(`This subscription is ${status}, so its bots can't run.`);
    }
  }

  _log(action, bot, by, details = {}, category = "high") {
    this.core.audit.log({
      category,
      action,
      by,
      botId: bot.botId ?? null,
      guildId: bot.guildId,
      details: { subscriptionId: bot.subscriptionId, ...details },
    });
  }
}
