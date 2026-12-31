import { DiscordjsErrorCodes } from "discord.js";
import Config from "@umc/core/config/config.js";
import { conflict } from "@umc/core/utils/errors.js";
import { mapLimit, sleep } from "@umc/core/utils/helpers.js";
import logger from "@umc/core/utils/logger.js";
import { MusicBot } from "./bot/MusicBot.js";
import { remoteControl, remoteState } from "./bot/remote.js";
import { Sources } from "./sources/index.js";

/** How long a bot that doesn't start waits for its next try. */
const RETRY_MS = [30_000, 60_000, 5 * 60_000, 15 * 60_000];
const CLAIM_MS = 60_000;

/**
 * All music bots of this process. The database says which bots should run; `reconcile` makes it
 * so, after a crash, after a change by another process and after Discord was away.
 */
export class Fleet {
  /** @param {import("@umc/core/Core.js").Core} core */
  constructor(core, { sources = new Sources(), bot = {} } = {}) {
    this.core = core;
    this.sources = sources;
    this.botOptions = bot;
    this.bots = new Map();
    this.starting = new Map();
    this.problems = new Map();
    this.claims = new Map();
    this.timer = null;
    this.isStopping = false;
  }

  /** Starts every bot that should run, in the way the settings say. */
  async startAll() {
    const { MODE, BATCH_SIZE, BATCH_DELAY, SEQUENTIAL_DELAY } = Config.STARTUP;
    const wanted = this.core.subscriptions.repository.listActiveBots().map((bot) => bot.botId);
    const size = { parallel: wanted.length, sequential: 1, batched: BATCH_SIZE }[MODE];
    const delay = MODE === "sequential" ? SEQUENTIAL_DELAY : BATCH_DELAY;
    logger.info(`Starting ${wanted.length} music bot(s)`, "Fleet");
    for (let index = 0; index < wanted.length && !this.isStopping; index += size) {
      if (index > 0) await sleep(delay);
      await Promise.allSettled(wanted.slice(index, index + size).map((id) => this.start(id)));
    }
    this.timer = setInterval(
      () => void this.reconcile(),
      Config.MONITORING.SUBCONTROLLER_HEALTH_INTERVAL,
    );
    this.timer.unref();
    const online = this.statistics().online;
    logger.success(`${online} of ${wanted.length} music bot(s) online`, "Fleet");
  }

  isRunning(botId) {
    return this.bots.has(botId);
  }

  statusOf(botId) {
    const bot = this.bots.get(botId);
    if (bot) return bot.status();
    const problem = this.problems.get(botId);
    return problem ? { online: false, name: null, avatarUrl: null, error: problem.message } : null;
  }

  /** What a bot plays, for a remote control. Null while it is offline. */
  remote(botId) {
    const bot = this.bots.get(botId);
    return bot ? remoteState(bot) : null;
  }

  async control(botId, input, by) {
    const bot = this.bots.get(botId);
    if (!bot) throw conflict("This bot is offline. Start it first.");
    return remoteControl(bot, input, by);
  }

  statistics() {
    const states = [...this.bots.values()].map((bot) => bot.status());
    return {
      online: states.filter((state) => state.online).length,
      playing: states.filter((state) => state.playing && !state.playing.paused).length,
      listeners: states.reduce((sum, state) => sum + state.listeners, 0),
      servers: new Set([...this.bots.values()].map((bot) => bot.guildId)).size,
      problems: this.problems.size,
    };
  }

  /** Two requests to start the same bot become one. */
  async start(botId) {
    if (this.isStopping) throw conflict("The system is shutting down.");
    if (this.bots.has(botId)) return;
    if (!this.starting.has(botId)) {
      const work = this._start(botId).finally(() => this.starting.delete(botId));
      this.starting.set(botId, work);
    }
    await this.starting.get(botId);
  }

  async _start(botId) {
    let bot;
    try {
      bot = new MusicBot({ fleet: this, id: botId, ...this.botOptions });
      await bot.start();
      // The subscription may have ended while the bot was connecting.
      if (this.isStopping || !this._shouldRun(botId)) {
        await bot.stop();
        return;
      }
      this.bots.set(botId, bot);
      this.problems.delete(botId);
      this.core.events.emit("fleet", { botId, online: true });
    } catch (error) {
      await bot?.stop().catch(() => {});
      this._failed(botId, error);
      throw error;
    }
  }

  async stop(botId) {
    await this.starting.get(botId)?.catch(() => {});
    const bot = this.bots.get(botId);
    this.bots.delete(botId);
    this.problems.delete(botId);
    if (!bot) return;
    await bot.stop();
    this.core.events.emit("fleet", { botId, online: false });
  }

  async restart(botId) {
    await this.stop(botId);
    await this.start(botId);
  }

  async stopAll() {
    await Promise.allSettled([...this.bots.keys()].map((botId) => this.stop(botId)));
  }

  async shutdown() {
    this.isStopping = true;
    clearInterval(this.timer);
    await Promise.allSettled(this.starting.values());
    await this.stopAll();
  }

  /** @returns {Promise<{ botId: string, message: string }[]>} the bots that didn't start */
  async applySubscription(subscriptionId) {
    const results = await mapLimit(
      this.core.bots.listBySubscription(subscriptionId),
      Config.STARTUP.BATCH_SIZE,
      async ({ botId }) => {
        if (!this._shouldRun(botId)) return this.stop(botId);
        const running = this.bots.get(botId);
        if (!running) return this.start(botId);
        const { guildId } = running;
        running.reload();
        // A bot that moved to a subscription in another server starts from the beginning.
        return running.guildId === guildId ? null : this.restart(botId);
      },
    );
    const bots = this.core.bots.listBySubscription(subscriptionId);
    return results.flatMap((result, index) =>
      result.status === "rejected"
        ? [{ botId: bots[index]?.botId, message: result.reason.message }]
        : [],
    );
  }

  refreshSubscription(subscriptionId) {
    for (const { botId } of this.core.bots.listBySubscription(subscriptionId)) {
      this.bots.get(botId)?.reload();
    }
  }

  async applyProfile(botId, fields) {
    return (await this.bots.get(botId)?.applyProfile(fields)) ?? [];
  }

  /** Language, DJ role and messages are the same for all bots of a subscription. */
  updateSettings(bot, changes) {
    for (const { botId } of this.core.bots.listBySubscription(bot.record.subscriptionId)) {
      this.core.player.updateSettings(botId, bot.guildId, changes);
    }
  }

  /** Starts what should run and stops what shouldn't. */
  async reconcile() {
    if (this.isStopping) return;
    try {
      const wanted = new Set(
        this.core.subscriptions.repository.listActiveBots().map((bot) => bot.botId),
      );
      for (const [botId, bot] of this.bots) {
        if (!wanted.has(botId)) await this.stop(botId);
        else bot.reload();
      }
      for (const botId of this.problems.keys()) {
        if (!wanted.has(botId)) this.problems.delete(botId);
      }
      if (!Config.FEATURES.AUTO_RESTART_FAILED_BOTS) return;
      const due = [...wanted].filter(
        (botId) => !this.bots.has(botId) && (this.problems.get(botId)?.retryAt ?? 0) <= Date.now(),
      );
      await mapLimit(due, Config.STARTUP.BATCH_SIZE, (botId) => this.start(botId));
    } catch (error) {
      logger.error("The fleet couldn't be checked", "Fleet", error);
    }
  }

  /** Discord ended the session of a bot for good, for example after its token was reset. */
  lost(bot) {
    if (this.bots.get(bot.id) !== bot) return;
    this.bots.delete(bot.id);
    void bot.stop();
    this._failed(bot.id, new Error("Discord ended the session"));
  }

  // Bots that share a server ----------------------------------------------------------------------

  _shouldRun(botId) {
    return this.core.subscriptions.repository.listActiveBots().some((bot) => bot.botId === botId);
  }

  _inGuild(guildId) {
    return [...this.bots.values()]
      .filter((bot) => bot.guildId === guildId && bot.isReady && bot.guild)
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  inChannel(guildId, channelId) {
    return this._inGuild(guildId).find((bot) => bot.channelId === channelId) ?? null;
  }

  /** A bot of the same subscription that nobody listens to and that can enter the channel. */
  findFree(bot, channel) {
    const others = this._inGuild(bot.guildId).filter(
      (other) =>
        other !== bot &&
        other.record.subscriptionId === bot.record.subscriptionId &&
        !other.isBusy &&
        other.client.channels.cache.has(channel.id),
    );
    return others.find((other) => !other.channelId) ?? others[0] ?? null;
  }

  /**
   * Several bots read the same chat message and one of them answers: the one in the person's voice
   * channel, else a free one, else the first. All bots get the same answer because it is worked
   * out once per message.
   */
  answers(bot, message) {
    const now = Date.now();
    let claim = this.claims.get(message.id);
    if (!claim) {
      for (const [id, old] of this.claims) {
        if (old.until > now) break;
        this.claims.delete(id);
      }
      claim = { botId: this._choose(bot, message)?.id, until: now + CLAIM_MS };
      this.claims.set(message.id, claim);
    }
    return claim.botId === bot.id;
  }

  _choose(bot, message) {
    const candidates = this._inGuild(bot.guildId).filter(
      (other) =>
        other.subscription.prefix === bot.subscription.prefix &&
        other.hasMessageContent &&
        other.client.channels.cache.has(message.channelId),
    );
    const channelId = message.member?.voice?.channelId;
    if (!channelId) return candidates[0];
    return (
      candidates.find((other) => other.channelId === channelId) ??
      candidates.find((other) => !other.channelId) ??
      candidates.find((other) => !other.isBusy) ??
      candidates[0]
    );
  }

  _failed(botId, error) {
    const attempts = (this.problems.get(botId)?.attempts ?? 0) + 1;
    const wait = RETRY_MS[Math.min(attempts, RETRY_MS.length) - 1];
    this.problems.set(botId, { message: error.message, attempts, retryAt: Date.now() + wait });
    logger.warn(`Bot ${botId} isn't online: ${error.message}`, "Fleet");
    if (error.code === DiscordjsErrorCodes.TokenInvalid) this.core.tokens.reportRefused(botId);
    this.core.events.emit("fleet", { botId, online: false });
  }
}
