/**
 * Bot Manager
 * Manages lifecycle of all music bot instances in the server
 * Updated to use centralized managers for token and profile data
 */

import logger from "../../shared/utils/logger.js";
import MusicBot from "../../MusicBot/MusicBot.js";
import SQLiteService from "../../shared/database/SQLiteService.js";
import SecretManager from "../../shared/security/SecretManager.js";
import ProfileRepository from "../../shared/database/repositories/ProfileRepository.js";
import SystemSettingsRepository from "../../shared/database/repositories/SystemSettingsRepository.js";
import TokenRepository from "../../shared/database/repositories/TokenRepository.js";

export class BotManager {
  constructor(subController) {
    this.subController = subController;
    this.bots = new Map(); // botId -> MusicBot instance
    this.botErrors = new Map(); // botId -> Error message
    this.isInitialized = false;
    this.profileRepository = new ProfileRepository();
    this.tokenRepository = new TokenRepository();
    this.systemSettingsRepository = new SystemSettingsRepository();
  }

  /**
   * Initialize the Bot Manager
   */
  async initialize() {
    try {
      logger.info("Initializing Bot Manager...", "BotManager");
      this.isInitialized = true;
      logger.success("Bot Manager initialized", "BotManager");
    } catch (error) {
      logger.error("Failed to initialize Bot Manager", "BotManager", error);
      throw error;
    }
  }

  /**
   * Start a music bot
   * @param {string} botId - Bot ID
   * @param {string} serverId - Server ID
   * @param {object} subscription - Subscription data
   */
  async startBot(botId, serverId, subscription) {
    try {
      // Handle overloaded call from restoration logic: startBot(botId, fullBotObject)
      if (typeof serverId === "object" && !subscription) {
        subscription = serverId;
        serverId = subscription.server_id || subscription.serverId;
      }

      // Always inject Ramadan mode flag so MusicBot play command has it (dashboard/redeem pass subscription without it).
      // Read from DB/Config here so we don't depend on MainController (works if SubController is separate).
      const ramadanModeEnabled = await this._getRamadanModeEnabled();
      subscription = { ...subscription, ramadanModeEnabled };

      // Check if bot is already running
      if (this.bots.has(botId)) {
        logger.warn(`Bot ${botId} is already running`, "BotManager");
        return this.bots.get(botId);
      }

      logger.info(`Starting bot ${botId}...`, "BotManager");

      // Get bot token and profile from managers if available
      const token = await this._getBotToken(botId);
      if (!token) {
        throw new Error(
          `Token not found for bot ${botId}. Ensure it exists in encrypted token storage.`,
        );
      }

      const profile = await this._getBotProfile(botId);

      // Get global config for YouTube settings
      let youtubeConfig = {};
      try {
        const Config = (await import("../../config/config.js")).default;
        youtubeConfig = Config.YOUTUBE || {};
      } catch (err) {
        logger.debug("Could not load global YouTube config", "BotManager");
      }

      // Create new music bot instance
      const musicBot = new MusicBot({
        botId,
        token,
        serverId: serverId || subscription?.serverId || subscription?.server_id,
        ownerId: subscription?.ownerId || subscription?.owner_id,
        profile,
        subscription,
        manager: this,
        ...youtubeConfig, // Spread YouTube config (COOKIES_PATH, PREFERRED_ITAG)
      });

      // Initialize and start the bot
      await musicBot.initialize();
      await musicBot.start();

      // Store bot instance
      this.bots.set(botId, musicBot);
      this.botErrors.delete(botId); // Clear any previous error

      logger.success(`Bot ${botId} started successfully`, "BotManager");
      return musicBot;
    } catch (error) {
      this.botErrors.set(botId, error.message || "Unknown error");
      logger.error(
        `Failed to start bot ${botId}: ${error.message}`,
        "BotManager",
      );
      throw error;
    }
  }

  /**
   * Stop a music bot
   * @param {string} botId - Bot ID
   */
  async stopBot(botId) {
    try {
      const bot = this.bots.get(botId);
      if (!bot) {
        logger.warn(`Bot ${botId} is not running`, "BotManager");
        return;
      }

      logger.info(`Stopping bot ${botId}...`, "BotManager");

      await bot.shutdown();
      this.bots.delete(botId);

      logger.success(`Bot ${botId} stopped successfully`, "BotManager");
    } catch (error) {
      logger.error(`Failed to stop bot ${botId}`, "BotManager", error);
      throw error;
    }
  }

  /**
   * Restart a music bot
   */
  async restartBot(botId) {
    try {
      const bot = this.bots.get(botId);
      if (bot) {
        const subscription = bot.config.subscription;
        const serverId = bot.config.serverId;
        await this.stopBot(botId);
        await this.startBot(botId, serverId, subscription);
      } else {
        throw new Error(`Bot ${botId} is not running`);
      }
    } catch (error) {
      logger.error(`Failed to restart bot ${botId}`, "BotManager", error);
      throw error;
    }
  }

  /**
   * Update bot profile (name, avatar, etc.)
   */
  async updateBotProfile(botId, profileUpdate) {
    try {
      const bot = this.bots.get(botId);
      if (!bot) return;

      logger.info(`Updating profile for bot ${botId}...`, "BotManager");
      await bot.updateProfile(profileUpdate);
    } catch (error) {
      logger.error(
        `Failed to update profile for bot ${botId}`,
        "BotManager",
        error,
      );
    }
  }

  /**
   * Persist bot profile changes through the main controller profile service.
   * @param {string} botId - Bot client ID
   * @param {Object} profilePatch - Partial profile data (e.g. { tempChannelId: value })
   * @returns {Promise<void>}
   */
  async persistBotProfile(botId, profilePatch) {
    try {
      const profileService = this.subController?.mainController?.profileService;
      if (profileService) {
        await profileService.patchProfile(botId, profilePatch);
        return;
      }

      const botProfileManager =
        this.subController?.mainController?.botProfileManager;
      if (botProfileManager) {
        await botProfileManager.updateBotProfile(botId, profilePatch);
      }
    } catch (error) {
      logger.error(
        `Failed to persist profile for bot ${botId}`,
        "BotManager",
        error,
      );
    }
  }

  /**
   * Get a bot instance
   */
  getBot(botId) {
    return this.bots.get(botId);
  }

  /**
   * Get all running bots
   */
  getAllBots() {
    return Array.from(this.bots.values());
  }

  /**
   * Get all bots assigned to a specific server
   * @param {string} serverId
   */
  getBotsForServer(serverId) {
    return Array.from(this.bots.values()).filter(
      (bot) => bot.config.serverId === serverId,
    );
  }

  /**
   * Get bots in a server that are not currently in a voice channel
   * @param {string} serverId
   */
  getAvailableBotsForServer(serverId) {
    return this.getBotsForServer(serverId).filter(
      (bot) =>
        !bot.client.guilds.cache.get(serverId)?.members.me?.voice?.channelId,
    );
  }

  /**
   * Check if a bot is running
   */
  isBotRunning(botId) {
    return this.bots.has(botId);
  }

  /**
   * Get bot error message if it failed to start
   */
  getBotError(botId) {
    return this.botErrors.get(botId);
  }

  /**
   * Get bot token
   * @private
   */
  async _getBotToken(botId) {
    try {
      // Use TokenManager from MainController if available
      if (this.subController.mainController?.tokenManager) {
        return await this.subController.mainController.tokenManager.getToken(
          botId,
        );
      }

      if (!SQLiteService.initialized) {
        return null;
      }

      const tokenRow = this.tokenRepository.findByAssignedBotId(botId);

      if (!tokenRow?.encrypted_token || !tokenRow?.token_key_version) {
        return null;
      }

      return SecretManager.decryptTokenSecret(
        tokenRow.encrypted_token,
        tokenRow.token_key_version,
      );
    } catch (error) {
      return null;
    }
  }

  /**
   * Get bot profile
   * @private
   */
  async _getBotProfile(botId) {
    try {
      // Use BotProfileManager from MainController if available
      if (this.subController.mainController?.botProfileManager) {
        return await this.subController.mainController.botProfileManager.getBotProfile(
          botId,
        );
      }

      return this.profileRepository.getByBotId(botId) || {};
    } catch (error) {
      return {};
    }
  }

  /**
   * Get global Ramadan mode flag (same source as SubscriptionManager: DB or Config).
   * Public so MusicBot play command can read current value at run time (not just startup snapshot).
   * @returns {Promise<boolean>}
   */
  async getRamadanModeEnabled() {
    return this._getRamadanModeEnabled();
  }

  /**
   * @private
   */
  async _getRamadanModeEnabled() {
    if (SQLiteService.initialized) {
      return this.systemSettingsRepository.getBoolean(
        "feature.ramadan_mode_enabled",
        false,
      );
    }
    try {
      const Config = (await import("../../config/config.js")).default;
      return Config.FEATURES?.RAMADAN_MODE_ENABLED === true;
    } catch {
      return false;
    }
  }

  /**
   * Get statistics
   */
  getStatistics() {
    const bots = this.getAllBots();
    return {
      total: bots.length,
      online: bots.filter((bot) => bot.isOnline()).length,
      offline: bots.filter((bot) => !bot.isOnline()).length,
    };
  }

  /**
   * Shutdown all bots
   */
  async shutdown() {
    try {
      const shutdownPromises = [];
      for (const [botId] of this.bots) {
        shutdownPromises.push(this.stopBot(botId));
      }
      await Promise.all(shutdownPromises);
      this.bots.clear();
    } catch (error) {
      logger.error("Error during bot shutdown", "BotManager", error);
    }
  }
}

export default BotManager;
