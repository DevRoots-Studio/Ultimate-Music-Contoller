/**
 * Music Bot Instance
 * Represents a single music bot running in the server
 */

import {
  Client,
  GatewayIntentBits,
  Collection,
  ActivityType,
  MessageFlags,
} from "discord.js";
import { getVoiceConnection } from "@discordjs/voice";
import { DisTube } from "distube";
import { YtDlpPlugin } from "@distube/yt-dlp";
import YouTubePlugin from "../shared/utils/YouTubePlugin.js";
import logger from "../shared/utils/logger.js";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import {
  logInteraction,
  logInfraction,
} from "../shared/utils/interactionLogger.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export class MusicBot {
  constructor(config) {
    this.config = config; // { botId, token, serverId, ownerId, profile, subscription, manager }
    this.client = null;
    this.distube = null;
    this.commands = new Collection();
    this.aliases = new Collection();
    this.isReady = false;
    this.loggerPrefix = `MusicBot[${config.botId}]`;
    this._rejoinTimer = null;
    this._isRejoining = false;
    this._tempChannelEmptyTimers = new Map();
    this._tempChannelEmptyDebounceMs = 1500;
  }

  /**
   * Initialize the music bot
   */
  async initialize() {
    try {
      logger.custom(
        "🎵",
        `Initializing music bot ${this.config.botId}...`,
        this.loggerPrefix,
      );

      // Create Discord Client
      this.client = new Client({
        intents: [
          GatewayIntentBits.Guilds,
          GatewayIntentBits.GuildVoiceStates,
          GatewayIntentBits.GuildMessages,
          GatewayIntentBits.MessageContent,
        ],
      });

      // Initialize DisTube
      const ytDlpOptions = { update: true };
      if (this.config.COOKIES_PATH) {
        ytDlpOptions.cookies = this.config.COOKIES_PATH;
      }

      this.distube = new DisTube(this.client, {
        emitAddSongWhenCreatingQueue: false,
        emitAddListWhenCreatingQueue: false,
        savePreviousSongs: true,
        plugins: [
          new YouTubePlugin(this.config),
          new YtDlpPlugin(ytDlpOptions),
        ],
        emitNewSongOnly: true,
        emitAddSongWhenCreatingQueue: false,
        emitAddListWhenCreatingQueue: false,
      });

      // Load Handlers
      await this._loadHandlers();

      // Setup internal events
      this._setupClientEvents();

      logger.success(
        `Music bot ${this.config.botId} initialized`,
        this.loggerPrefix,
      );
    } catch (error) {
      logger.error(
        `Failed to initialize music bot ${this.config.botId}`,
        this.loggerPrefix,
        error,
      );
      throw error;
    }
  }

  /**
   * Start the bot (Login)
   */
  async start() {
    try {
      if (!this.config.token) {
        throw new Error("Bot token is missing");
      }
      if (!this.config.token.includes(".")) {
        throw new Error("Invalid token format");
      }

      logger.info("Logging in...", this.loggerPrefix);
      await this.client.login(this.config.token);
    } catch (error) {
      logger.error("Failed to login", this.loggerPrefix, error);
      throw error;
    }
  }

  /**
   * Stop the bot
   */
  async shutdown() {
    try {
      logger.info("Shutting down...", this.loggerPrefix);
      if (this.distube) {
        try {
          const queue = this.distube.getQueue(this.config.serverId);
          if (queue) await queue.stop();
        } catch (e) {
          /* Ignore */
        }
      }
      if (this.client) {
        this.client.destroy();
      }
      for (const timer of this._tempChannelEmptyTimers.values()) {
        clearTimeout(timer);
      }
      this._tempChannelEmptyTimers.clear();
      this.isReady = false;
      logger.success("Bot shut down successfully", this.loggerPrefix);
    } catch (error) {
      logger.error("Error during shutdown", this.loggerPrefix, error);
    }
  }

  /**
   * Update bot profile/customization
   */
  async updateProfile(profile) {
    try {
      const oldProfile = { ...this.config.profile };
      this.config.profile = { ...this.config.profile, ...profile };
      if (!this.client.user) return;

      // Update Name
      if (
        this.config.profile.name &&
        this.config.profile.name !== this.client.user.username
      ) {
        try {
          logger.info(
            `Attempting to update name to: ${this.config.profile.name}`,
            this.loggerPrefix,
          );
          await this.client.user.setUsername(this.config.profile.name);
          logger.success(
            `Updated bot name to: ${this.config.profile.name}`,
            this.loggerPrefix,
          );
        } catch (err) {
          logger.warn(
            `Failed to update bot name: ${err.message}`,
            this.loggerPrefix,
          );

          // Handle Name Collision or Rate Limit
          if (
            err.message.includes("Too many users have this username") ||
            err.code === 50035
          ) {
            try {
              const randomNum = Math.floor(1000 + Math.random() * 9000); // 4 digit random
              const newName = `DevRoots Music Bot ${randomNum}`;
              logger.info(
                `Name collision detected. Retrying with default name: ${newName}`,
                this.loggerPrefix,
              );
              await this.client.user.setUsername(newName);
              // Update local config to reflect the forced change
              this.config.profile.name = newName;
              logger.success(
                `Successfully updated bot name to fallback: ${newName}`,
                this.loggerPrefix,
              );
            } catch (retryErr) {
              logger.error(
                `Failed to apply fallback name: ${retryErr.message}`,
                this.loggerPrefix,
              );
            }
          }
        }
      }

      // Update Avatar
      if (
        this.config.profile.avatarUrl &&
        (this.config.profile.avatarUrl !== oldProfile.avatarUrl ||
          !this.client.user.avatar)
      ) {
        try {
          logger.info(
            `Attempting to update avatar from: ${this.config.profile.avatarUrl}`,
            this.loggerPrefix,
          );

          // Fetch the image first to ensure it's valid and get the buffer
          const response = await fetch(this.config.profile.avatarUrl);
          if (!response.ok) {
            throw new Error(
              `Failed to fetch avatar image: ${response.statusText}`,
            );
          }

          const arrayBuffer = await response.arrayBuffer();
          const buffer = Buffer.from(arrayBuffer);

          await this.client.user.setAvatar(buffer);
          logger.success(`Updated bot avatar successfully`, this.loggerPrefix);
        } catch (err) {
          logger.warn(
            `Failed to update bot avatar: ${err.message}`,
            this.loggerPrefix,
          );
        }
      }

      // Sync voice channel status (Respecting Temp Channel Priority)
      const targetChannelId =
        this.config.profile.tempChannelId || this.config.profile.permChannelId;

      if (targetChannelId) {
        await this._rejoinTargetChannel(targetChannelId);
      }

      this._updatePresence();
    } catch (error) {
      logger.error("Failed to update bot profile", this.loggerPrefix, error);
    }
  }

  isOnline() {
    return this.isReady && this.client?.isReady();
  }

  getEmoji(key, fallback, options = {}) {
    const emojiService =
      this.config.manager?.subController?.mainController?.emojiService;
    if (!emojiService?.get) {
      return fallback;
    }

    return emojiService.get(this.config.botId, key, fallback, options);
  }

  /**
   * Helper to get all files in a directory recursively
   * @private
   */
  _getFilesRecursively(dir) {
    let results = [];
    const list = fs.readdirSync(dir);

    for (const file of list) {
      const filePath = path.join(dir, file);
      const stat = fs.statSync(filePath);

      if (stat && stat.isDirectory()) {
        results = results.concat(this._getFilesRecursively(filePath));
      } else if (file.endsWith(".js")) {
        results.push(filePath);
      }
    }
    return results;
  }

  /**
   * Load commands, buttons, and events
   * @private
   */
  async _loadHandlers() {
    // Load Commands
    const commandsPath = path.join(__dirname, "Commands");
    if (fs.existsSync(commandsPath)) {
      const commandFiles = this._getFilesRecursively(commandsPath);
      for (const filePath of commandFiles) {
        try {
          const { default: command } = await import(`file://${filePath}`);
          if (command && command.name) {
            this.commands.set(command.name, command);
            if (command.aliases && Array.isArray(command.aliases)) {
              command.aliases.forEach((alias) =>
                this.aliases.set(alias, command.name),
              );
            }
            logger.debug(`Loaded command: ${command.name}`, this.loggerPrefix);
          }
        } catch (err) {
          logger.error(
            `Failed to load command at ${filePath}`,
            this.loggerPrefix,
            err,
          );
        }
      }
    }

    // Load Events
    const eventsPath = path.join(__dirname, "Events");
    if (fs.existsSync(eventsPath)) {
      const eventFiles = this._getFilesRecursively(eventsPath);
      for (const filePath of eventFiles) {
        try {
          const { default: event } = await import(`file://${filePath}`);
          if (event && event.name) {
            if (event.type === "distube") {
              this.distube.on(event.name, (...args) =>
                event.execute(...args, this),
              );
            } else {
              this.client.on(event.name, (...args) =>
                event.execute(...args, this),
              );
            }
            logger.debug(`Loaded event: ${event.name}`, this.loggerPrefix);
          }
        } catch (err) {
          logger.error(
            `Failed to load event at ${filePath}`,
            this.loggerPrefix,
            err,
          );
        }
      }
    }
  }

  /**
   * Setup client events
   * @private
   */
  _setupClientEvents() {
    this.client.once("clientReady", async () => {
      this.isReady = true;
      logger.custom(
        "🚀",
        `Bot is ready! Logged in as ${this.client.user.tag}`,
        this.loggerPrefix,
      );

      await this._reconcileAuthorizedGuilds("ready_guild_reconcile");

      // Reset tempChannelId on startup (in memory and database)
      this.config.profile.tempChannelId = null;

      // Persist reset to database via BotProfileManager (single source of truth)
      try {
        const persisted = await this._persistProfilePatch({
          tempChannelId: null,
        });
        if (persisted) {
          logger.debug("Reset tempChannelId on startup", this.loggerPrefix);
        } else {
          logger.warn(
            "BotProfileManager unavailable; tempChannelId reset in memory only (DB may be stale)",
            this.loggerPrefix,
          );
        }
      } catch (err) {
        logger.warn(
          "Failed to reset tempChannelId in database",
          this.loggerPrefix,
          err,
        );
      }

      // updateProfile will handle joining persistent channel if set
      await this.updateProfile(this.config.profile);

      await this.config.manager?.subController?.mainController?.emojiService
        ?.syncMusicBot(this)
        .catch((error) => {
          logger.warn(
            `Failed to sync custom emojis on ready: ${error.message}`,
            this.loggerPrefix,
          );
        });
    });

    this.client.on("error", (err) =>
      logger.error("Discord Client Error", this.loggerPrefix, err),
    );

    this.client.on("guildCreate", async (guild) => {
      await this._enforceAuthorizedGuildMembership(guild, "guild_join_guard", {
        logJoin: true,
      });
    });

    // Message Command Handler (Enhanced Multi-Bot Logic)
    this.client.on("messageCreate", async (message) => {
      if (message.author.bot || !message.guild) return;

      // 1. Identify Command and Alias
      // Load latest profile from Manager (SQL-aware)
      const botProfileManager =
        this.config.manager.subController.mainController.botProfileManager;
      const currentProfile =
        (await botProfileManager.getBotProfile(this.config.botId)) ||
        this.config.profile;
      this.config.profile = currentProfile;

      // Prefix logic: Subscriptions manage the prefix (all bots in a sub share it)
      const prefix = this.config.subscription.prefix ?? "";

      if (prefix !== "" && !message.content.startsWith(prefix)) return;

      const args = message.content.slice(prefix.length).trim().split(/ +/);
      const cmdName = args.shift().toLowerCase();
      const commandName = this.commands.has(cmdName)
        ? cmdName
        : this.aliases.get(cmdName);
      const command = this.commands.get(commandName);

      if (!command) return;

      // 2. Determine Permission to Respond (Leader Election)
      const scope = command.scope || "voice"; // Default to voice for safety
      const serverId = message.guild.id;

      if (scope === "global") {
        // GLOBAL SCOPE LOGIC:
        // Only the bot with the lowest ID among all ONLINE bots in this server responds.
        const serverBots = this.config.manager.getBotsForServer(serverId);
        const onlineBots = serverBots.filter((b) => b.isOnline());
        onlineBots.sort((a, b) => a.config.botId.localeCompare(b.config.botId));

        if (
          onlineBots.length > 0 &&
          onlineBots[0].config.botId !== this.config.botId
        ) {
          return; // I am not the leader for global commands
        }
      } else {
        // VOICE SCOPE LOGIC (Current Affinity logic):
        const userVoiceChannel = message.member?.voice?.channel;

        if (userVoiceChannel) {
          const myChannelId = message.guild.members.me?.voice?.channelId;

          // A. Am I already in the user's channel?
          if (myChannelId && myChannelId === userVoiceChannel.id) {
            // I am the designated bot.
          }
          // B. Am I in a DIFFERENT channel?
          else if (myChannelId && myChannelId !== userVoiceChannel.id) {
            return; // I am busy elsewhere.
          }
          // C. I am free. Is someone else in that channel?
          else {
            const serverBots = this.config.manager.getBotsForServer(serverId);
            const siblingInChannel = serverBots.find(
              (b) =>
                b.config.botId !== this.config.botId &&
                b.client.guilds.cache.get(serverId)?.members.me?.voice
                  ?.channelId === userVoiceChannel.id,
            );

            if (siblingInChannel) return; // Channel already has a bot.

            // D. No bot is there. Allocation via Lowest ID among FREE bots.
            const freeBots = serverBots.filter(
              (b) =>
                !b.client.guilds.cache.get(serverId)?.members.me?.voice
                  ?.channelId,
            );
            freeBots.sort((a, b) =>
              a.config.botId.localeCompare(b.config.botId),
            );

            if (
              freeBots.length > 0 &&
              freeBots[0].config.botId !== this.config.botId
            ) {
              return; // Another free bot will take this.
            }
          }
        } else {
          // User is not in voice, but this is a voice command (e.g., !play)
          // We still need a leader to reply with "Join a voice channel"
          const serverBots = this.config.manager.getBotsForServer(serverId);
          const onlineBots = serverBots.filter((b) => b.isOnline());
          onlineBots.sort((a, b) =>
            a.config.botId.localeCompare(b.config.botId),
          );

          if (
            onlineBots.length > 0 &&
            onlineBots[0].config.botId !== this.config.botId
          ) {
            return;
          }
        }
      }

      // --- EXECUTE COMMAND ---
      try {
        if (
          command.ownerOnly &&
          message.author.id !== this.config.ownerId &&
          this.config.subscription.ownerId !== message.author.id
        ) {
          return message.reply(
            `${this.getEmoji("common.error", "❌")} This command is for the bot owner only.`,
          );
        }

        if (scope === "voice") {
          const userVoiceChannel = message.member?.voice?.channel;
          const myChannelId = message.guild.members.me?.voice?.channelId;

          if (!userVoiceChannel) {
            const reason = "User is not in any voice channel.";
            await logInfraction(this.client, {
              userId: message.author.id,
              guildName: message.guild.name,
              guildId: message.guild.id,
              action: `Command: ${cmdName}`,
              reason,
              botId: this.config.botId,
            });
            return;
            // return message.reply(
            //   `${this.getEmoji("common.error", "❌")} | ${reason}`,
            // );
          }
          if (myChannelId && myChannelId !== userVoiceChannel.id) {
            const reason = "User is in a different voice channel.";
            await logInfraction(this.client, {
              userId: message.author.id,
              guildName: message.guild.name,
              guildId: message.guild.id,
              action: `Command: ${cmdName}`,
              reason,
              botId: this.config.botId,
            });
            return message.reply(
              `${this.getEmoji("common.error", "❌")} | ${reason}`,
            );
          }
        }

        await command.execute(message, args, this);
      } catch (error) {
        logger.error(
          `Error executing command ${cmdName}`,
          this.loggerPrefix,
          error,
        );
        message.reply(
          `${this.getEmoji("common.error", "❌")} An error occurred while executing that command.`,
        );
      }
    });

    // Button/Interaction Handler
    this.client.on("interactionCreate", async (interaction) => {
      await logInteraction(interaction);

      if (!interaction.isButton()) return;
      try {
        if (interaction.customId.startsWith("player_")) {
          const vc = interaction.member?.voice?.channel;
          const myVcId = interaction.guild?.members.me?.voice?.channelId;

          if (!vc || (myVcId && myVcId !== vc.id)) {
            const reason = !vc
              ? "User is not in any voice channel."
              : "User is in a different voice channel.";
            await logInfraction(this.client, {
              userId: interaction.user.id,
              guildName: interaction.guild?.name || "DM",
              guildId: interaction.guild?.id || "DM",
              action: `Button: ${interaction.customId}`,
              reason,
              botId: this.config.botId,
            });
            return interaction.reply({
              content: `${this.getEmoji("common.error", "❌")} | ${reason}`,
              flags: MessageFlags.Ephemeral,
            });
          }
        }

        const buttonsPath = path.join(__dirname, "buttons");
        const buttonAction = interaction.customId.split("_")[0];
        const buttonFile = path.join(buttonsPath, `${buttonAction}.js`);
        if (fs.existsSync(buttonFile)) {
          const { default: button } = await import(`file://${buttonFile}`);
          await button.execute(interaction, this);
        }
      } catch (err) {
        logger.error(
          `Failed to execute button interaction: ${interaction.customId}`,
          this.loggerPrefix,
          err,
        );
      }
    });

    // Integrated Voice State Management (Recovery + Auto-Return)
    this.client.on("voiceStateUpdate", async (oldState, newState) => {
      const myId = this.client.user?.id;
      const isMe = newState.member?.id === myId;
      const permChannelId = this.config.profile.permChannelId;
      const tempChannelId = this.config.profile.tempChannelId;

      // CASE 1: The Bot itself moved or disconnected (Recovery Logic)
      if (isMe) {
        // Determine where the bot SHOULD be
        const targetChannelId = tempChannelId || permChannelId;
        if (!targetChannelId) return;

        // If the bot is NOT in its target channel
        if (newState.channelId !== targetChannelId) {
          if (!newState.channelId) {
            // Case A: Bot was disconnected
            logger.info(
              `Bot disconnected. Rejoining ${tempChannelId ? "temporary" : "permanent"} channel: ${targetChannelId}`,
              this.loggerPrefix,
            );
            if (this._rejoinTimer) clearTimeout(this._rejoinTimer);
            this._rejoinTimer = setTimeout(
              () => this._rejoinTargetChannel(targetChannelId),
              2000,
            );
          } else if (tempChannelId && newState.channelId === permChannelId) {
            // Case B: Bot has a temp channel but ended up in perm channel (e.g. manual move or leave command)
            logger.debug(
              `Bot in permanent channel while temp channel is set. Syncing state...`,
              this.loggerPrefix,
            );
            await this._syncTempChannelState(null);
          } else if (!tempChannelId && newState.channelId !== permChannelId) {
            // Case C: No temp channel, but bot is not in perm channel
            logger.info(
              `Bot moved from permanent channel. Forcing return to: ${permChannelId}`,
              this.loggerPrefix,
            );
            if (this._rejoinTimer) clearTimeout(this._rejoinTimer);
            this._rejoinTimer = setTimeout(
              () => this._rejoinTargetChannel(permChannelId),
              2000,
            );
          }
        }
        return; // Processing for 'Me' is complete
      }

      // CASE 2: Someone else moved (Auto-Return Logic)
      // We only care if they LEFT our current temp channel
      if (tempChannelId && oldState.channelId === tempChannelId) {
        try {
          // Check occupancy of the temp channel
          const tempChannel =
            oldState.channel ||
            (await this.client.channels.fetch(tempChannelId));
          if (tempChannel?.isVoiceBased()) {
            this._checkAndReturnFromTemp(tempChannel);
          }
        } catch (error) {
          logger.debug(
            `Error triggering temp channel check: ${error.message}`,
            this.loggerPrefix,
          );
          // If channel doesn't exist (Unknown Channel), clear it
          if (
            error.code === 10003 ||
            error.message?.includes("Unknown Channel")
          ) {
            logger.warn(
              `Temp channel ${tempChannelId} no longer exists. Clearing assignment.`,
              this.loggerPrefix,
            );
            await this._syncTempChannelState(null);
          }
        }
      }
    });
  }

  _updatePresence() {
    if (!this.client.user) return;

    // Use profile.activity to set the bot's status (online, idle, dnd, etc.)
    const statusInput = (
      this.config.profile.activity || "online"
    ).toLowerCase();
    const validStatuses = ["online", "idle", "dnd", "invisible"];
    const botStatus = validStatuses.includes(statusInput)
      ? statusInput
      : "online";

    // Activity text ALWAYS uses the value from the bot's profile
    const activityName = this.config.profile.activity || "Music";
    const activityType = ActivityType.Playing;

    this.client.user.setPresence({
      activities: [{ name: activityName, type: activityType }],
      status: botStatus,
    });
  }

  /**
   * Update the voice channel status or text channel topic with music info
   * @param {string|null} statusText - The text to display, or null to clear
   * @param {TextChannel} textChannel - Optional text channel to update topic
   */
  async _updateChannelStatus(statusText, textChannel = null) {
    try {
      const displayStatus = statusText
        ? `Playing: ${statusText}`
        : "No music playing";

      // 1. Update Voice Channel Status
      // Ensure we have a valid serverId string
      const serverIdStr =
        typeof this.config.serverId === "object"
          ? this.config.serverId.server_id || this.config.serverId.serverId
          : this.config.serverId;

      const guild = this.client.guilds.cache.get(serverIdStr);
      const voiceChannelId = guild?.members.me?.voice?.channelId;

      if (voiceChannelId) {
        try {
          await this.client.rest.put(
            `/channels/${voiceChannelId}/voice-status`,
            {
              body: {
                status: displayStatus,
              },
            },
          );
        } catch (err) {
          // Fallback if rest.put fails or not supported (e.g. newer djs version might have it differently)
          const voiceChannel = await this.client.channels.fetch(voiceChannelId);
          if (voiceChannel && typeof voiceChannel.setStatus === "function") {
            await voiceChannel
              .setStatus(displayStatus)
              .catch((err) =>
                logger.debug(
                  `Failed to set voice status: ${err.message}`,
                  this.loggerPrefix,
                ),
              );
          }
        }
      }

      // 2. Update Text Channel Topic (if provided)
      if (textChannel && typeof textChannel.setTopic === "function") {
        await textChannel.setTopic(displayStatus);
      }
    } catch (error) {
      // Silently fail as some channels might not support this or permissions might be missing
      logger.debug(
        `Failed to update channel status: ${error.message}`,
        this.loggerPrefix,
      );
    }
  }

  /**
   * Ensures the guild has no existing voice connection (DisTube or orphan)
   * so that distube.voices.join() or distube.play() can succeed.
   * If targetChannelId is provided and the bot is already in that channel, skips
   * leave so the bot does not disconnect/reconnect unnecessarily.
   * @param {import("discord.js").Guild} guild
   * @param {string} [targetChannelId] - If set and bot is already in this channel, leave is skipped
   */
  async ensureGuildVoiceReadyForJoin(guild, targetChannelId) {
    const me = guild.members.me;
    if (targetChannelId && me?.voice?.channelId === targetChannelId) {
      return;
    }
    const leaveResult = this.distube.voices.leave(guild);
    if (leaveResult != null && typeof leaveResult.catch === "function") {
      await leaveResult.catch(() => {});
    }
    const conn = getVoiceConnection(guild.id);
    if (conn) conn.destroy();
  }

  async _joinPersistentChannel() {
    const permChannelId = this.config.profile.permChannelId;
    if (!permChannelId) return;
    try {
      const channel = await this.client.channels.fetch(permChannelId);
      if (channel && channel.isVoiceBased()) {
        const me = channel.guild.members.me;
        if (me?.voice?.channelId === permChannelId) {
          logger.debug(
            `Already in persistent channel ${permChannelId}`,
            this.loggerPrefix,
          );
          return;
        }

        logger.info(
          `Joining persistent channel ${permChannelId}...`,
          this.loggerPrefix,
        );
        await this.ensureGuildVoiceReadyForJoin(channel.guild);
        await this.distube.voices.join(channel);
      }
    } catch (error) {
      logger.error(
        `Failed to join persistent channel`,
        this.loggerPrefix,
        error,
      );

      // If channel doesn't exist, reset it in database to prevent infinite loops
      if (error.code === 10003 || error.message?.includes("Unknown Channel")) {
        logger.warn(
          `Permanent channel ${permChannelId} no longer exists. Resetting in profile.`,
          this.loggerPrefix,
        );
        await this._updateProfileField("permChannelId", null);
      }
    }
  }

  /**
   * Rejoin a target channel (either perm or temp)
   * @private
   */
  async _rejoinTargetChannel(channelId) {
    if (!channelId || this._isRejoining) return;
    this._isRejoining = true;
    try {
      const channel = await this.client.channels.fetch(channelId);
      if (channel && channel.isVoiceBased()) {
        const me = channel.guild.members.me;
        if (me?.voice?.channelId === channelId) {
          logger.debug(
            `Already in target channel ${channelId}`,
            this.loggerPrefix,
          );
          return;
        }

        logger.info(
          `Rejoining target channel ${channelId}...`,
          this.loggerPrefix,
        );
        await this.ensureGuildVoiceReadyForJoin(channel.guild);
        await this.distube.voices.join(channel);
      }
    } catch (error) {
      logger.error(
        `Failed to rejoin target channel ${channelId}`,
        this.loggerPrefix,
        error,
      );

      // If channel doesn't exist, reset it in database
      if (error.code === 10003 || error.message?.includes("Unknown Channel")) {
        logger.warn(
          `Target channel ${channelId} no longer exists. Resetting in profile.`,
          this.loggerPrefix,
        );

        if (channelId === this.config.profile.tempChannelId) {
          await this._updateProfileField("tempChannelId", null);
        } else if (channelId === this.config.profile.permChannelId) {
          await this._updateProfileField("permChannelId", null);
        }
      }
    } finally {
      this._isRejoining = false;
      this._rejoinTimer = null;
    }
  }

  /**
   * Sync temp channel state to database
   * @private
   */
  async _syncTempChannelState(tempChannelId) {
    await this._updateProfileField("tempChannelId", tempChannelId);
  }

  /**
   * Update a specific field in the bot's profile and persist to database
   * @private
   */
  async _updateProfileField(field, value) {
    try {
      this.config.profile[field] = value;

      await this._persistProfilePatch({
        [field]: value,
      });

      logger.debug(
        `Synced profile field '${field}': ${value || "null"}`,
        this.loggerPrefix,
      );
    } catch (error) {
      logger.warn(
        `Failed to sync profile field '${field}'`,
        this.loggerPrefix,
        error,
      );
    }
  }

  async _persistProfilePatch(profilePatch) {
    const mainController = this.config.manager?.subController?.mainController;
    const profileService = mainController?.profileService;

    if (profileService) {
      await profileService.patchProfile(this.config.botId, profilePatch);
      return true;
    }

    const botProfileManager = mainController?.botProfileManager;
    if (botProfileManager) {
      await botProfileManager.updateBotProfile(this.config.botId, profilePatch);
      return true;
    }

    return false;
  }

  _resolveExpectedGuildId() {
    const rawServerId =
      this.config.serverId ??
      this.config.subscription?.serverId ??
      this.config.subscription?.server_id ??
      null;

    if (!rawServerId) {
      return null;
    }

    if (typeof rawServerId === "string") {
      const normalized = rawServerId.trim();
      return normalized === "" ? null : normalized;
    }

    if (typeof rawServerId === "object") {
      const nested =
        rawServerId.server_id || rawServerId.serverId || rawServerId.id || null;
      if (typeof nested === "string" && nested.trim() !== "") {
        return nested.trim();
      }
    }

    return null;
  }

  async _auditGuildTenancy(
    action,
    {
      actualGuildId = null,
      source,
      status = "success",
      reason = null,
      errorMessage = null,
    } = {},
  ) {
    const auditManager =
      this.config.manager?.subController?.mainController?.auditManager;
    if (!auditManager?.log) {
      return;
    }

    await auditManager.log({
      category: "high",
      action,
      serverId: actualGuildId,
      botId: this.config.botId,
      status,
      details: {
        botId: this.config.botId,
        subscriptionId: this.config.subscription?.id || null,
        expectedGuildId: this._resolveExpectedGuildId(),
        actualGuildId,
        actorUserId: null,
        source,
        reason,
        errorMessage,
      },
    });
  }

  async _leaveUnauthorizedGuild(guild, source, reason = null) {
    try {
      await guild.leave();
      await this._auditGuildTenancy("Bot Left Unauthorized Guild", {
        actualGuildId: guild.id,
        source,
        reason,
      });
    } catch (error) {
      await this._auditGuildTenancy("Bot Left Unauthorized Guild", {
        actualGuildId: guild.id,
        source,
        reason,
        status: "failed",
        errorMessage: error?.message || "Unknown error",
      });
    }
  }

  async _enforceAuthorizedGuildMembership(
    guild,
    source = "guild_join_guard",
    { logJoin = false } = {},
  ) {
    if (!guild?.id) {
      return true;
    }

    const expectedGuildId = this._resolveExpectedGuildId();
    if (expectedGuildId && guild.id === expectedGuildId) {
      return true;
    }

    const reason = expectedGuildId
      ? "guild_not_assigned_to_subscription"
      : "missing_expected_guild_assignment";

    if (logJoin) {
      await this._auditGuildTenancy("Unauthorized Guild Join Detected", {
        actualGuildId: guild.id,
        source,
        status: "failed",
        reason,
      });
    }

    await this._leaveUnauthorizedGuild(guild, source, reason);
    return false;
  }

  async _reconcileAuthorizedGuilds(source = "ready_guild_reconcile") {
    const guildCache = this.client?.guilds?.cache;
    if (!guildCache?.values) {
      return;
    }

    for (const guild of guildCache.values()) {
      await this._enforceAuthorizedGuildMembership(guild, source);
    }
  }

  /**
   * Check if temp channel is empty and return to permanent channel
   * @private
   */
  async _checkAndReturnFromTemp(channel) {
    if (!channel || !channel.members) return;

    const channelId = channel.id;

    // Count non-bot members
    const humanCount = channel.members.filter((m) => !m.user.bot).size;

    if (humanCount > 0) {
      const existingTimer = this._tempChannelEmptyTimers.get(channelId);
      if (existingTimer) {
        clearTimeout(existingTimer);
        this._tempChannelEmptyTimers.delete(channelId);
      }
      return;
    }

    const existingTimer = this._tempChannelEmptyTimers.get(channelId);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }

    logger.debug(
      `Temp channel ${channelId} is empty. Debouncing auto-return before stopping playback.`,
      this.loggerPrefix,
    );

    const timer = setTimeout(async () => {
      this._tempChannelEmptyTimers.delete(channelId);

      if (this.config.profile.tempChannelId !== channelId) {
        logger.debug(
          `Skipping temp channel auto-return for ${channelId}; assignment already changed.`,
          this.loggerPrefix,
        );
        return;
      }

      let refreshedChannel = null;
      try {
        refreshedChannel = await this.client.channels.fetch(channelId);
      } catch (error) {
        logger.debug(
          `Failed to refetch temp channel ${channelId}: ${error.message}`,
          this.loggerPrefix,
        );
        return;
      }

      if (!refreshedChannel?.isVoiceBased?.() || !refreshedChannel.members) {
        return;
      }

      const refreshedHumanCount = refreshedChannel.members.filter(
        (member) => !member.user.bot,
      ).size;
      if (refreshedHumanCount > 0) {
        logger.debug(
          `Humans rejoined temp channel ${channelId} during debounce. Keeping playback active.`,
          this.loggerPrefix,
        );
        return;
      }

      const permChannelId = this.config.profile.permChannelId;
      logger.info(
        `Temp channel ${channelId} remained empty after debounce. Stopping playback and returning to permanent channel: ${permChannelId || "None"}`,
        this.loggerPrefix,
      );

      await this._syncTempChannelState(null);

      try {
        const queue = this.distube.getQueue(refreshedChannel.guild.id);
        if (queue) {
          logger.info(
            `Stopping queue because temporary channel ${channelId} remained empty after confirmation.`,
            this.loggerPrefix,
          );
          await queue.stop();
        }
      } catch (err) {
        logger.debug(`Failed to stop queue: ${err.message}`, this.loggerPrefix);
      }

      if (permChannelId) {
        setTimeout(() => this._rejoinTargetChannel(permChannelId), 1500);
      } else {
        await this.distube.voices
          .leave(refreshedChannel.guild)
          .catch((err) =>
            logger.debug(
              `Failed to leave voice: ${err.message}`,
              this.loggerPrefix,
            ),
          );
      }
    }, this._tempChannelEmptyDebounceMs);

    this._tempChannelEmptyTimers.set(channelId, timer);
  }
}

export default MusicBot;
