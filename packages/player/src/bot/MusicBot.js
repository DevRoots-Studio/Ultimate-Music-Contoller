import { createHash, randomBytes } from "node:crypto";
import {
  ActivityType,
  ChannelType,
  Client,
  Events,
  GatewayIntentBits,
  Options,
  PermissionFlagsBits,
} from "discord.js";
import { invalid, unavailable } from "@umc/core/utils/errors.js";
import { withTimeout } from "@umc/core/utils/helpers.js";
import logger from "@umc/core/utils/logger.js";
import Config from "@umc/core/config/config.js";
import { notice, plain } from "@umc/core/ui/kit.js";
import { AudioOutput } from "../engine/audio.js";
import { GuildPlayer } from "../engine/GuildPlayer.js";
import { VoiceLink } from "../engine/VoiceLink.js";
import { assertPublicUrl } from "../sources/direct.js";
import { handleClick } from "./clicks.js";
import { findCommand, parseMessage, slashCommands } from "./commands.js";
import { Context, Refusal } from "./Context.js";
import { translator } from "./i18n.js";
import { Panel } from "./Panel.js";

/** Someone who changes channels is gone for a moment. */
const EMPTY_GRACE_MS = 1_500;
const EMPTY_LEAVE_MS = 3 * 60_000;
const IDLE_LEAVE_MS = 5 * 60_000;
const SAVE_EVERY_MS = 30_000;
const HOME_RETRIES_MS = [2_000, 10_000, 60_000, 5 * 60_000];
const LISTS = 200;
const MAX_PICTURE = 8 * 1024 * 1024;

const STATUSES = ["online", "idle", "dnd", "invisible"];
const APPEARANCE = { name: "name", avatarUrl: "picture", bannerUrl: "banner" };
const UPLOADS = new Set(["avatarUrl", "bannerUrl"]);

const isUpload = (url) =>
  /^https:\/\/(cdn\.discordapp\.com|media\.discordapp\.net)\/(ephemeral-)?attachments\//.test(
    url ?? "",
  );

const createClient = (intents) =>
  new Client({
    intents,
    // A bot lives for months in one server. It has no use for old messages.
    makeCache: Options.cacheWithLimits({
      ...Options.DefaultMakeCacheSettings,
      MessageManager: 10,
      ReactionManager: 0,
      GuildStickerManager: 0,
      GuildEmojiManager: 0,
      GuildScheduledEventManager: 0,
      GuildInviteManager: 0,
      PresenceManager: 0,
    }),
    allowedMentions: { parse: [] },
  });

/** One Discord account that plays music in the server of its subscription. */
export class MusicBot {
  /**
   * @param {{
   *   fleet: import("../Fleet.js").Fleet, id: string,
   *   client?: (intents: number[], bot: MusicBot) => Client, output?: () => AudioOutput,
   *   voice?: (options: object) => VoiceLink
   * }} options the last three are replaced by the simulator
   */
  constructor({ fleet, id, client, output, voice }) {
    this.fleet = fleet;
    this.core = fleet.core;
    this.sources = fleet.sources;
    this.id = id;
    this.name = `Bot ${id}`;
    this.createClient = client ?? createClient;
    this.icon = this.core.emojis.for(id);
    this.textChannelId = null;
    this.votes = new Set();
    this.lists = new Map();
    this.timers = new Map();
    this.homeRetries = 0;
    this.isPausedAlone = false;
    this.hasMessageContent = true;
    this.isStopping = false;
    this.reload();

    const audio = output?.() ?? new AudioOutput();
    this.voice =
      voice?.({ bot: this, output: audio }) ?? new VoiceLink({ botId: id, output: audio });
    const settings = this.core.player.getSettings(id, this.guildId);
    this.player = new GuildPlayer({
      output: audio,
      stream: (track, options) => this.sources.stream(track, options),
      related: (track, seen) => this._related(track, seen),
      volume: settings.volume,
      autoplay: settings.autoplay,
    });
    this.panel = new Panel(this);
    this._listenToPlayer();
  }

  /** Reads the subscription and the profile again. */
  reload() {
    this.record = this.core.bots.get(this.id);
    this.subscription = this.core.subscriptions.get(this.record.subscriptionId);
    this.guildId = this.subscription.guildId;
    this.profile = this.core.bots.getProfile(this.id) ?? {};
  }

  get isReady() {
    return Boolean(this.client?.isReady());
  }

  get guild() {
    return this.client?.guilds.cache.get(this.guildId) ?? null;
  }

  get channelId() {
    return this.guild?.members.me?.voice?.channelId ?? null;
  }

  get textChannel() {
    return this.client?.channels.cache.get(this.textChannelId) ?? null;
  }

  /** The people who hear the bot. */
  get listeners() {
    const channel = this.client?.channels.cache.get(this.channelId);
    return channel ? [...channel.members.values()].filter((member) => !member.user.bot) : [];
  }

  /** The voice channels of the server that the bot can see, for a choice outside Discord. */
  voiceChannels() {
    const channels = this.guild ? [...this.guild.channels.cache.values()] : [];
    return channels
      .filter(
        (channel) =>
          [ChannelType.GuildVoice, ChannelType.GuildStageVoice].includes(channel.type) &&
          channel.permissionsFor(this.client.user)?.has(PermissionFlagsBits.ViewChannel),
      )
      .sort((a, b) => a.rawPosition - b.rawPosition)
      .map((channel) => ({
        id: channel.id,
        name: channel.name,
        people: channel.members.filter((member) => !member.user.bot).size,
      }));
  }

  /** Busy bots stay where they are; the others may be sent to someone. */
  get isBusy() {
    return this.listeners.length > 0;
  }

  get t() {
    const { locale } = this.core.player.getSettings(this.id, this.guildId);
    return translator(locale ?? this.core.settings.defaultLocale);
  }

  // Life ------------------------------------------------------------------------------------------

  async start() {
    const token = this.core.tokens.secretFor(this.id);
    const base = [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildVoiceStates,
      GatewayIntentBits.GuildMessages,
    ];
    try {
      await this._connect([...base, GatewayIntentBits.MessageContent], token);
    } catch (error) {
      if (!/disallowed intents/i.test(error.message) && error.code !== 4014) throw error;
      this.hasMessageContent = false;
      this.log("warn", "Message Content is off in the developer portal: only slash commands work");
      await this._connect(base, token);
    }
    this.name = this.client.user.displayName ?? this.client.user.username;
    this.log("success", `Online as ${this.client.user.username}`);
    await this._settleIn(token);
  }

  async _connect(intents, token) {
    const client = this.createClient(intents, this);
    this.client = client;
    this._listenToDiscord(client);
    const ready = new Promise((resolve) => client.once(Events.ClientReady, resolve));
    try {
      await client.login(token);
      await withTimeout(ready, Config.STARTUP.READY_TIMEOUT, "Discord didn't answer in time");
    } catch (error) {
      await client.destroy().catch(() => {});
      throw error;
    }
  }

  /** What isn't needed to play. Nothing here may stop the bot. */
  async _settleIn(token) {
    for (const guild of this.client.guilds.cache.values()) await this._guardGuild(guild);
    this.showPresence();
    const steps = {
      "Slash commands": () => this._registerCommands(),
      Session: () => this._resume(),
      Home: () => (this.player.isActive ? null : this.goHome()),
      Appearance: () => this._applyChangedAppearance(),
      Icons: () => this.core.emojis.sync(this.id, token),
    };
    void (async () => {
      for (const [name, step] of Object.entries(steps)) {
        if (this.isStopping) return;
        try {
          await step();
        } catch (error) {
          this.log("warn", `${name}: ${error.message}`);
        }
      }
    })();
    this._every("save", SAVE_EVERY_MS, () => this._saveSession());
  }

  async stop() {
    if (this.isStopping) return;
    this.isStopping = true;
    this._saveSession();
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
    const wasPlaying = this.player.isActive;
    if (wasPlaying) await withTimeout(this._setVoiceStatus(null), 2_000).catch(() => {});
    this.panel.destroy();
    this.player.destroy();
    this.voice.leave();
    await this.client?.destroy().catch(() => {});
    this.log("info", "Offline");
  }

  // Music -----------------------------------------------------------------------------------------

  /** Goes to a voice channel. @param {string} channelId */
  async join(channelId, { textChannelId = null } = {}) {
    const channel =
      this.client.channels.cache.get(channelId) ?? (await this.client.channels.fetch(channelId));
    const mention = { channel: `<#${channelId}>` };
    const permissions = channel.permissionsFor(this.client.user);
    const needed = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect];
    if (!permissions?.has([...needed, PermissionFlagsBits.Speak])) {
      throw new Refusal("error.voice_permission", mention);
    }
    if (this.channelId !== channelId) {
      if (channel.full && !permissions.has(PermissionFlagsBits.MoveMembers)) {
        throw new Refusal("error.channel_full", mention);
      }
    }
    if (textChannelId) this.textChannelId = textChannelId;
    this._cancel("empty", "leave", "idle", "home");
    try {
      await this.voice.join(channel);
    } catch (error) {
      this.log("warn", `Can't connect to voice: ${error.cause?.message ?? error.message}`);
      throw new Refusal("error.voice_failed", mention);
    }
    // On a stage a bot starts in the audience.
    if (channel.isVoiceBased?.() && this.guild.members.me?.voice?.suppress) {
      await this.guild.members.me.voice.setSuppressed(false).catch(() => {});
    }
  }

  async stopPlaying({ by = null } = {}) {
    this.player.stop();
    this.core.player.deleteSession(this.id, this.guildId);
    await this.panel.finish({ stoppedBy: by });
    await this._setVoiceStatus(null);
    this.showPresence();
    this._waitForIdle();
  }

  /** To its permanent channel, or out of voice when it has none. */
  async goHome() {
    this._cancel("empty", "leave", "idle", "home");
    const home = this.profile.permChannelId;
    if (!home) {
      this.voice.leave();
      return;
    }
    if (this.channelId === home) return;
    try {
      await this.join(home);
      this.homeRetries = 0;
    } catch (error) {
      if (error.code === 10003) {
        this.log("warn", "The permanent channel was deleted");
        this.core.bots.profiles.patch(this.id, { permChannelId: null });
        this.reload();
        this.voice.leave();
        return;
      }
      const wait = HOME_RETRIES_MS[Math.min(this.homeRetries, HOME_RETRIES_MS.length - 1)];
      this.homeRetries += 1;
      this._after("home", wait, () => this.goHome());
    }
  }

  async _related(track, seen) {
    const found = await this.sources.related(track, seen);
    if (!found || !this.core.contentGuard.isEnabled) return found;
    const { allowed } = await this.core.contentGuard.check(found);
    return allowed ? found : null;
  }

  _listenToPlayer() {
    this.player.on("start", (track) => {
      this.votes.clear();
      this._cancel("idle");
      this.core.player.recordPlay({
        botId: this.id,
        guildId: this.guildId,
        userId: track.requestedBy ?? null,
        ...track,
      });
      void this._setVoiceStatus(track.title);
      this.showPresence();
      const { announce } = this.core.player.getSettings(this.id, this.guildId);
      if (announce) void this.panel.show();
      else this.panel.refresh();
    });
    for (const event of ["start", "change", "finish"]) {
      this.player.on(event, () => this.core.events.emit("player", { botId: this.id }));
    }
    this.player.on("change", () => this.panel.refresh());
    this.player.on("fail", (track) => {
      const text = this.t("play.failed", { title: plain(track.title, 100) });
      this.textChannel?.send(notice("warning", text)).catch(() => {});
    });
    this.player.on("finish", () => {
      this.core.player.deleteSession(this.id, this.guildId);
      void this.panel.finish();
      void this._setVoiceStatus(null);
      this.showPresence();
      this._waitForIdle();
    });
  }

  _waitForIdle() {
    if (this.channelId === this.profile.permChannelId) return;
    this._after("idle", IDLE_LEAVE_MS, () => this.goHome());
  }

  // Discord ---------------------------------------------------------------------------------------

  _listenToDiscord(client) {
    client.on(Events.Error, (error) => this.log("error", "Discord client", error));
    client.on(Events.Invalidated, () => this.fleet.lost(this));
    client.on(Events.GuildCreate, (guild) => void this._guardGuild(guild, { isNew: true }));
    client.on(Events.GuildUpdate, () => this._rememberServer());
    client.on(Events.MessageCreate, (message) => this._onMessage(message));
    client.on(Events.InteractionCreate, (interaction) => this._onInteraction(interaction));
    client.on(Events.VoiceStateUpdate, (before, after) => this._onVoice(before, after));
  }

  _rememberServer() {
    if (this.guild) this.core.subscriptions.rememberServer(this.guildId, this.guild.name);
  }

  /** A bot belongs to one server. Anywhere else someone would use what another person pays for. */
  async _guardGuild(guild, { isNew = false } = {}) {
    if (guild.id === this.guildId) {
      this._rememberServer();
      return;
    }
    let error = null;
    try {
      await guild.leave();
    } catch (reason) {
      error = reason;
    }
    this.core.audit.log({
      category: "high",
      action: "Left a server outside the subscription",
      botId: this.id,
      guildId: guild.id,
      status: error ? "failed" : "success",
      details: { expectedGuildId: this.guildId, justJoined: isNew, error: error?.message ?? null },
    });
  }

  async _onMessage(message) {
    if (message.author.bot || message.guildId !== this.guildId || !message.content) return;
    const { prefix } = this.subscription;
    const parsed = parseMessage(message.content, { prefix, botId: this.id });
    if (!parsed) return;
    const isMentioned = /^<@!?\d+>/.test(message.content);
    if (!isMentioned && !this.fleet.answers(this, message)) return;

    const ctx = new Context(this, { message });
    // Without a prefix the word may be part of a chat between people who don't listen.
    if (!isMentioned && prefix === "" && !ctx.voiceChannel) return;
    await this._run(ctx, async () => {
      if (parsed.usage) throw new Refusal("error.usage", { usage: parsed.usage });
      await parsed.command.run(ctx, parsed.options);
    });
  }

  async _onInteraction(interaction) {
    if (interaction.guildId !== this.guildId) return;
    if (interaction.isAutocomplete()) {
      await this._suggest(interaction);
      return;
    }
    const ctx = new Context(this, { interaction });
    if (interaction.isChatInputCommand()) {
      const command = findCommand(interaction.commandName);
      if (!command) return;
      const options = Object.fromEntries(
        interaction.options.data.map((option) => [option.name, option.value]),
      );
      await this._run(ctx, () => command.run(ctx, options));
    } else if (interaction.customId) {
      await this._run(ctx, () => handleClick(ctx));
    }
  }

  async _run(ctx, work) {
    try {
      await work();
    } catch (error) {
      if (!(error instanceof Refusal) && error.name !== "DomainError") {
        this.log("error", "A command failed", error);
      }
      await ctx.fail(error).catch((reason) => this.log("debug", `No answer: ${reason.message}`));
    }
  }

  /** Completes a search while someone types. Discord waits three seconds at most. */
  async _suggest(interaction) {
    const typed = String(interaction.options.getFocused()).trim();
    let choices = [];
    try {
      if (!typed) {
        choices = this.core.player
          .listFavorites(interaction.user.id)
          .map(({ title, url }) => ({ name: title, value: url }));
      } else if (!/^https?:/i.test(typed)) {
        const found = await this.sources.suggest(typed);
        choices = [...new Set([typed, ...found])].map((text) => ({ name: text, value: text }));
      }
    } catch (error) {
      this.log("debug", `Suggestions: ${error.message}`);
    }
    await interaction
      .respond(
        choices
          .filter(({ value }) => value.length <= 100)
          .slice(0, 10)
          .map(({ name, value }) => ({ name: name.slice(0, 100), value })),
      )
      .catch(() => {});
  }

  _onVoice(before, after) {
    if (after.guild.id !== this.guildId || this.isStopping) return;
    if (after.id === this.client.user.id) {
      if (before.channelId && !after.channelId) this._onDisconnected();
      else if (before.channelId !== after.channelId) this._checkListeners();
      return;
    }
    const mine = this.channelId;
    if (mine && (before.channelId === mine || after.channelId === mine)) this._checkListeners();
  }

  /** Someone sent the bot out, or the connection was lost for good. */
  _onDisconnected() {
    this._cancel("empty", "leave", "idle");
    if (this.player.isActive) void this.stopPlaying();
    if (this.profile.permChannelId) this._after("home", 2_000, () => this.goHome());
  }

  /** Music for nobody waits, and after a while the bot goes home. */
  _checkListeners() {
    if (this.listeners.length > 0) {
      this._cancel("empty", "leave");
      if (this.isPausedAlone) this.player.resume();
      this.isPausedAlone = false;
      return;
    }
    if (this.timers.has("empty") || this.timers.has("leave")) return;
    this._after("empty", EMPTY_GRACE_MS, () => {
      if (this.listeners.length > 0 || !this.channelId) return;
      if (this.player.pause()) this.isPausedAlone = true;
      if (this.channelId === this.profile.permChannelId) return;
      this._after("leave", EMPTY_LEAVE_MS, async () => {
        this.isPausedAlone = false;
        if (this.player.isActive) await this.stopPlaying();
        await this.goHome();
      });
    });
  }

  reportInfraction(ctx) {
    this.core.audit.relay({
      category: "infractions",
      action: "Command from another voice channel",
      userId: ctx.user.id,
      botId: this.id,
      guildId: this.guildId,
      details: {
        command: ctx.interaction?.commandName ?? ctx.interaction?.customId ?? ctx.message?.content,
      },
    });
  }

  // Appearance ------------------------------------------------------------------------------------

  showPresence() {
    if (!this.isReady) return;
    const { activity, activityType, statusText } = this.profile;
    const wanted = statusText?.toLowerCase();
    const type = activityType ?? (activity ? "PLAYING" : "LISTENING");
    const name = activity ?? this.player.current?.title ?? "/play";
    this.client.user.setPresence({
      status: STATUSES.includes(wanted) ? wanted : "online",
      activities: [
        type === "CUSTOM"
          ? { name: "Custom Status", state: name, type: ActivityType.Custom }
          : {
              name: name.slice(0, 128),
              type: ActivityType[type[0] + type.slice(1).toLowerCase()],
            },
      ],
    });
  }

  /** The song under the name of the voice channel. It needs a permission the bot may not have. */
  async _setVoiceStatus(title) {
    const channelId = this.channelId;
    if (!channelId) return;
    await this.client.rest
      .put(`/channels/${channelId}/voice-status`, {
        body: { status: title ? `♪ ${title}`.slice(0, 200) : "" },
      })
      .catch((error) => this.log("debug", `Voice status: ${error.message}`));
  }

  /**
   * Shows changed profile fields on Discord.
   * @returns {Promise<string[]>} what Discord didn't accept
   */
  async applyProfile(fields) {
    this.reload();
    const warnings = [];
    for (const field of Object.keys(APPEARANCE)) {
      if (!fields.includes(field)) continue;
      try {
        await this._applyAppearance(field);
      } catch (error) {
        warnings.push(`The ${APPEARANCE[field]} wasn't changed: ${error.message}`);
      }
    }
    if (fields.some((field) => UPLOADS.has(field))) this._keepPictures();
    if (warnings.length === 0) this._rememberAppearance();
    if (["activity", "activityType", "statusText"].some((field) => fields.includes(field))) {
      this.showPresence();
    }
    if (fields.includes("permChannelId") && !this.player.isActive) await this.goHome();
    if (fields.includes("controlPanelImageUrl")) this.panel.refresh();
    return warnings;
  }

  async _applyAppearance(field) {
    const value = this.profile[field] ?? null;
    const { user } = this.client;
    if (field === "name") {
      if (!value || value === user.username) return;
      try {
        await user.setUsername(value);
      } catch (error) {
        throw invalid(
          /too fast|rate/i.test(error.message)
            ? "Discord allows two new names per hour. Try again later."
            : "Discord doesn't accept this name. It may be taken by too many others.",
        );
      }
      this.name = value;
      return;
    }
    const picture = value ? await loadPicture(value) : null;
    try {
      await (field === "avatarUrl" ? user.setAvatar(picture) : user.setBanner(picture));
    } catch (error) {
      this.log("debug", `Picture refused: ${error.message}`);
      throw invalid("Discord doesn't accept this picture right now. Try again in some minutes.");
    }
  }

  /**
   * Links to uploads end after a day. The picture itself stays at the account's own address, so
   * that one is stored; copying the look to another bot needs it.
   */
  _keepPictures() {
    const { user } = this.client;
    const size = { extension: "png", size: 1024 };
    const lasting = { avatarUrl: user.avatarURL(size), bannerUrl: user.bannerURL(size) };
    const changed = Object.entries(lasting).filter(
      ([field, url]) => url && isUpload(this.profile[field]),
    );
    if (changed.length === 0) return;
    this.core.bots.keepPictures(this.id, Object.fromEntries(changed));
    this.reload();
  }

  _appearanceHash() {
    const values = Object.keys(APPEARANCE).map((field) => this.profile[field] ?? null);
    return createHash("sha256").update(JSON.stringify(values)).digest("hex").slice(0, 16);
  }

  _rememberAppearance() {
    this.core.settings.store.setString(`bot.appearance.${this.id}`, this._appearanceHash());
  }

  /** After a bot got another account the new one has to look like the old one. */
  async _applyChangedAppearance() {
    const fields = Object.keys(APPEARANCE).filter((field) => this.profile[field]);
    const known = this.core.settings.store.getString(`bot.appearance.${this.id}`);
    if (fields.length === 0 || known === this._appearanceHash()) return;
    // Remembered first: names and pictures are limited, so a refused one isn't tried every start.
    this._rememberAppearance();
    for (const warning of await this.applyProfile(fields)) this.log("warn", warning);
  }

  async _registerCommands() {
    const commands = slashCommands();
    const hash = createHash("sha256").update(JSON.stringify(commands)).digest("hex").slice(0, 16);
    const key = `bot.commands.${this.id}`;
    if (this.core.settings.store.getString(key) === hash) return;
    await this.client.application.commands.set(commands);
    this.core.settings.store.setString(key, hash);
    this.log("info", `${commands.length} slash commands registered`);
  }

  // Memory ----------------------------------------------------------------------------------------

  /** Keeps a list of songs for the buttons under a message. @returns {string} the ID prefix */
  remember(tracks) {
    if (this.lists.size >= LISTS) this.lists.delete(this.lists.keys().next().value);
    const id = `list-${randomBytes(6).toString("base64url")}`;
    this.lists.set(id, tracks);
    return id;
  }

  recall(id) {
    return this.lists.get(id) ?? null;
  }

  _saveSession() {
    if (!this.player.isActive || !this.channelId) return;
    this.core.player.saveSession({
      botId: this.id,
      guildId: this.guildId,
      voiceChannelId: this.channelId,
      textChannelId: this.textChannelId,
      state: this.player.snapshot(),
    });
  }

  /** Continues the music after a restart when someone still waits for it. */
  async _resume() {
    const session = this.core.player
      .takeSessions(this.id)
      .find(({ guildId }) => guildId === this.guildId);
    if (!session) return;
    const channel = this.client.channels.cache.get(session.voiceChannelId);
    const isWaited = channel?.members?.some((member) => !member.user.bot);
    if (!isWaited) return;
    await this.join(session.voiceChannelId, { textChannelId: session.textChannelId });
    this.player.restore(session.state);
    this.log("info", "Continuing the music from before the restart");
  }

  status() {
    const track = this.player.current;
    return {
      online: this.isReady,
      name: this.name,
      avatarUrl: this.client?.user?.displayAvatarURL({ extension: "png", size: 256 }) ?? null,
      isInServer: Boolean(this.guild),
      serverName: this.guild?.name ?? null,
      voiceChannelId: this.channelId,
      listeners: this.listeners.length,
      ping: Math.max(0, Math.round(this.client?.ws.ping ?? 0)),
      messageContent: this.hasMessageContent,
      queued: this.player.upcoming.length,
      playing: track
        ? {
            title: track.title,
            artist: track.artist,
            url: track.url,
            thumbnail: track.thumbnail,
            duration: track.duration,
            position: Math.floor(this.player.position),
            paused: this.player.isPaused,
          }
        : null,
    };
  }

  log(level, message, error) {
    logger[level](message, `Bot ${this.name}`, error);
  }

  _after(name, ms, work) {
    clearTimeout(this.timers.get(name));
    const timer = setTimeout(() => {
      this.timers.delete(name);
      Promise.resolve()
        .then(work)
        .catch((error) => this.log("warn", `${name}: ${error.message}`));
    }, ms);
    timer.unref();
    this.timers.set(name, timer);
  }

  _every(name, ms, work) {
    this._after(name, ms, async () => {
      await work();
      if (!this.isStopping) this._every(name, ms, work);
    });
  }

  _cancel(...names) {
    for (const name of names) {
      clearTimeout(this.timers.get(name));
      this.timers.delete(name);
    }
  }
}

async function loadPicture(value) {
  const url = await assertPublicUrl(value);
  let response;
  try {
    response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(15_000) });
  } catch (error) {
    throw unavailable("The picture can't be downloaded.", error);
  }
  if (!response.ok || !response.headers.get("content-type")?.startsWith("image/")) {
    throw invalid("That link doesn't lead to a picture.");
  }
  if (Number(response.headers.get("content-length")) > MAX_PICTURE) {
    throw invalid("The picture is larger than 8 MB.");
  }
  const data = Buffer.from(await response.arrayBuffer());
  if (data.length > MAX_PICTURE) throw invalid("The picture is larger than 8 MB.");
  return data;
}
