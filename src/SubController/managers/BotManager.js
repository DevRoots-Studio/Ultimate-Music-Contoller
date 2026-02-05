/**
 * Bot Manager
 * Manages lifecycle of all music bot instances in the server
 */

import logger from "../../shared/utils/logger.js";
import MusicBot from "../../MusicBot/MusicBot.js";
import DatabaseService from "../../shared/database/DatabaseService.js";

export class BotManager {
  constructor(subController) {
    this.subController = subController;
    this.bots = new Map(); // botId -> MusicBot instance
    this.botErrors = new Map(); // botId -> Error message
    this.isInitialized = false;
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
   * @param {object} subscription - Subscription data
   */
  async startBot(botId, subscription) {
    try {
      // Check if bot is already running
      if (this.bots.has(botId)) {
        logger.warn(`Bot ${botId} is already running`, "BotManager");
        return this.bots.get(botId);
      }

      logger.info(`Starting bot ${botId}...`, "BotManager");

      // Get bot token from database
      const token = await this._getBotToken(botId);
      if (!token) {
        throw new Error(`No token found for bot ${botId}`);
      }

      // Get bot profile
      const profile = await this._getBotProfile(botId);

      // Create new music bot instance
      const musicBot = new MusicBot({
        botId,
        token,
        serverId:
          subscription.serverId ||
          this.subController.mainController?.config?.serverId,
        ownerId: subscription.ownerId,
        profile,
        subscription,
        manager: this, // Pass reference to self for coordination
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
      // logger.error(`Failed to start bot ${botId}`, "BotManager", error);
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
   * @param {string} botId - Bot ID
   */
  async restartBot(botId) {
    try {
      logger.info(`Restarting bot ${botId}...`, "BotManager");

      const bot = this.bots.get(botId);
      if (bot) {
        const subscription = bot.config.subscription;
        await this.stopBot(botId);
        await this.startBot(botId, subscription);
      } else {
        throw new Error(`Bot ${botId} is not running`);
      }

      logger.success(`Bot ${botId} restarted successfully`, "BotManager");
    } catch (error) {
      logger.error(`Failed to restart bot ${botId}`, "BotManager", error);
      throw error;
    }
  }

  /**
   * Update bot profile (name, avatar, etc.)
   * @param {string} botId - Bot ID
   * @param {object} profileUpdate - Profile updates
   */
  async updateBotProfile(botId, profileUpdate) {
    try {
      const bot = this.bots.get(botId);
      if (!bot) {
        logger.warn(
          `Bot ${botId} is not running, cannot update profile`,
          "BotManager",
        );
        return;
      }

      logger.info(`Updating profile for bot ${botId}...`, "BotManager");
      await bot.updateProfile(profileUpdate);
      logger.success(`Profile updated for bot ${botId}`, "BotManager");
    } catch (error) {
      logger.error(
        `Failed to update profile for bot ${botId}`,
        "BotManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Get a bot instance
   * @param {string} botId - Bot ID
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
   * @param {string} botId - Bot ID
   */
  isBotRunning(botId) {
    return this.bots.has(botId);
  }

  /**
   * Get bot error message if it failed to start
   * @param {string} botId - Bot ID
   */
  getBotError(botId) {
    return this.botErrors.get(botId);
  }

  /**
   * Get bot token from database
   * @private
   * @param {string} botId - Bot ID
   */
  async _getBotToken(botId) {
    try {
      const tokens = (await DatabaseService.get("tokens", "list")) || [];
      const tokenData = tokens.find((t) => t.botId === botId);
      return tokenData ? tokenData.token : null;
    } catch (error) {
      logger.error("Failed to get bot token", "BotManager", error);
      return null;
    }
  }

  /**
   * Get bot profile from database
   * @private
   * @param {string} botId - Bot ID
   */
  async _getBotProfile(botId) {
    try {
      const profiles =
        (await DatabaseService.get("subscriptions", "botProfiles")) || {};
      return profiles[botId] || {};
    } catch (error) {
      logger.error("Failed to get bot profile", "BotManager", error);
      return {};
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
      logger.info("Shutting down all bots...", "BotManager");

      const shutdownPromises = [];
      for (const [botId] of this.bots) {
        shutdownPromises.push(this.stopBot(botId));
      }

      await Promise.all(shutdownPromises);
      this.bots.clear();

      logger.success("All bots shut down", "BotManager");
    } catch (error) {
      logger.error("Error during bot shutdown", "BotManager", error);
      throw error;
    }
  }
}

export default BotManager;
