/**
 * Bot Profile Manager
 * Handles bot customization (avatar, name, description, banner, etc.)
 */

import DatabaseService from "../../shared/database/DatabaseService.js";
import logger from "../../shared/utils/logger.js";

export class BotProfileManager {
  constructor(mainController) {
    this.mainController = mainController;
  }

  /**
   * Initialize bot profile manager
   */
  async initialize() {
    logger.info("Initializing Bot Profile Manager...", "BotProfileManager");
    logger.success("Bot Profile Manager initialized", "BotProfileManager");
  }

  /**
   * Get bot profile
   * @param {string} botId - Bot client ID
   * @returns {Promise<Object|null>} Bot profile or null
   */
  async getBotProfile(botId) {
    try {
      const profiles =
        (await DatabaseService.get("subscriptions", "botProfiles")) || {};
      return profiles[botId] || null;
    } catch (error) {
      logger.error(
        `Failed to get bot profile for ${botId}`,
        "BotProfileManager",
        error
      );
      throw error;
    }
  }

  /**
   * Create or update bot profile
   * @param {string} botId - Bot client ID
   * @param {Object} profileData - Profile data
   * @returns {Promise<Object>} Updated profile
   */
  async updateBotProfile(botId, profileData) {
    try {
      const profiles =
        (await DatabaseService.get("subscriptions", "botProfiles")) || {};

      const currentProfile = profiles[botId] || {
        botId,
        createdAt: new Date().toISOString(),
      };

      // Merge updates
      const updatedProfile = {
        ...currentProfile,
        ...profileData,
        updatedAt: new Date().toISOString(),
      };

      profiles[botId] = updatedProfile;
      await DatabaseService.set("subscriptions", "botProfiles", profiles);

      logger.info(`Bot profile updated for ${botId}`, "BotProfileManager");

      // Send update command to sub-controller if bot is online
      await this._sendProfileUpdateCommand(botId, updatedProfile);

      return updatedProfile;
    } catch (error) {
      logger.error(
        `Failed to update bot profile for ${botId}`,
        "BotProfileManager",
        error
      );
      throw error;
    }
  }

  /**
   * Update bot name
   * @param {string} botId - Bot client ID
   * @param {string} name - New name
   * @returns {Promise<Object>} Updated profile
   */
  async updateBotName(botId, name) {
    if (!name || name.length < 2 || name.length > 32) {
      throw new Error("Bot name must be between 2 and 32 characters");
    }

    return await this.updateBotProfile(botId, { name });
  }

  /**
   * Update bot avatar
   * @param {string} botId - Bot client ID
   * @param {string} avatarUrl - Avatar URL
   * @returns {Promise<Object>} Updated profile
   */
  async updateBotAvatar(botId, avatarUrl) {
    if (!avatarUrl || !avatarUrl.startsWith("http")) {
      throw new Error("Invalid avatar URL");
    }

    return await this.updateBotProfile(botId, { avatarUrl });
  }

  /**
   * Update bot description (About Me)
   * @param {string} botId - Bot client ID
   * @param {string} description - Bot description
   * @returns {Promise<Object>} Updated profile
   */
  async updateBotDescription(botId, description) {
    if (description && description.length > 190) {
      throw new Error("Description must be 190 characters or less");
    }

    return await this.updateBotProfile(botId, { description });
  }

  /**
   * Update bot banner
   * @param {string} botId - Bot client ID
   * @param {string} bannerUrl - Banner URL
   * @returns {Promise<Object>} Updated profile
   */
  async updateBotBanner(botId, bannerUrl) {
    if (!bannerUrl || !bannerUrl.startsWith("http")) {
      throw new Error("Invalid banner URL");
    }

    return await this.updateBotProfile(botId, { bannerUrl });
  }

  /**
   * Update bot activity status
   * @param {string} botId - Bot client ID
   * @param {string} activity - Activity text
   * @returns {Promise<Object>} Updated profile
   */
  async updateBotActivity(botId, activity) {
    return await this.updateBotProfile(botId, { activity });
  }

  /**
   * Update temporary voice channel
   * @param {string} botId - Bot client ID
   * @param {string} tempChannelId - Temporary voice channel ID
   * @returns {Promise<Object>} Updated profile
   */
  async updateTempChannel(botId, tempChannelId) {
    return await this.updateBotProfile(botId, { tempChannelId });
  }

  /**
   * Update permanent voice channel
   * @param {string} botId - Bot client ID
   * @param {string} permChannelId - Permanent voice channel ID
   * @returns {Promise<Object>} Updated profile
   */
  async updatePermChannel(botId, permChannelId) {
    return await this.updateBotProfile(botId, { permChannelId });
  }

  /**
   * Get all bot profiles for a user
   * @param {string} ownerId - Owner user ID
   * @returns {Promise<Array>} Array of bot profiles
   */
  async getUserBotProfiles(ownerId) {
    try {
      const subscriptions =
        await this.mainController.subscriptionManager.getUserSubscriptions(
          ownerId
        );
      const profiles = [];

      for (const sub of subscriptions) {
        const profile = await this.getBotProfile(sub.botId);
        if (profile) {
          profiles.push({
            ...profile,
            subscription: sub,
          });
        }
      }

      return profiles;
    } catch (error) {
      logger.error(
        "Failed to get user bot profiles",
        "BotProfileManager",
        error
      );
      throw error;
    }
  }

  /**
   * Get all bot profiles in a server
   * @param {string} serverId - Server/Guild ID
   * @returns {Promise<Array>} Array of bot profiles
   */
  async getServerBotProfiles(serverId) {
    try {
      const subscriptions =
        await this.mainController.subscriptionManager.getServerSubscriptions(
          serverId
        );
      const profiles = [];

      for (const sub of subscriptions) {
        const profile = await this.getBotProfile(sub.botId);
        if (profile) {
          profiles.push({
            ...profile,
            subscription: sub,
          });
        }
      }

      return profiles;
    } catch (error) {
      logger.error(
        "Failed to get server bot profiles",
        "BotProfileManager",
        error
      );
      throw error;
    }
  }

  /**
   * Delete bot profile
   * @param {string} botId - Bot client ID
   * @returns {Promise<void>}
   */
  async deleteBotProfile(botId) {
    try {
      const profiles =
        (await DatabaseService.get("subscriptions", "botProfiles")) || {};
      delete profiles[botId];
      await DatabaseService.set("subscriptions", "botProfiles", profiles);

      logger.info(`Bot profile deleted for ${botId}`, "BotProfileManager");
    } catch (error) {
      logger.error("Failed to delete bot profile", "BotProfileManager", error);
      throw error;
    }
  }

  /**
   * Send profile update command to sub-controller
   * @private
   */
  async _sendProfileUpdateCommand(botId, profile) {
    try {
      const subscription =
        await this.mainController.subscriptionManager.getSubscription(botId);
      if (!subscription) return;

      await this.mainController.subControllerManager._sendCommandToSubController(
        subscription.serverId,
        {
          type: "UPDATE_BOT_PROFILE",
          botId,
          profile,
          timestamp: new Date().toISOString(),
        }
      );
    } catch (error) {
      logger.debug(
        "Could not send profile update command",
        "BotProfileManager"
      );
    }
  }

  /**
   * Shutdown the manager
   */
  async shutdown() {
    logger.info("Bot Profile Manager shutdown complete", "BotProfileManager");
  }
}

export default BotProfileManager;
