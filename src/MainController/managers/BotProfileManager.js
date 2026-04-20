/**
 * Bot Profile Manager
 * Handles bot customization (avatar, name, description, banner, etc.)
 * Updated for SQLite and Multi-Bot system
 */

import logger from "../../shared/utils/logger.js";
import ProfileRepository from "../../shared/database/repositories/ProfileRepository.js";

export class BotProfileManager {
  constructor(mainController) {
    this.mainController = mainController;
    this.profileRepository = new ProfileRepository();
  }

  /**
   * Initialize bot profile manager
   */
  async initialize() {
    logger.info("Initializing Bot Profile Manager...", "BotProfileManager");
    logger.success("Bot Profile Manager initialized", "BotProfileManager");
  }

  /**
   * Get bot profile from SQLite.
   * @param {string} botId - Bot client ID
   * @returns {Promise<Object|null>} Bot profile or null
   */
  async getBotProfile(botId) {
    try {
      return this.profileRepository.getByBotId(botId);
    } catch (error) {
      logger.error(
        `Failed to get bot profile for ${botId}`,
        "BotProfileManager",
        error,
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
      const currentProfile = (await this.getBotProfile(botId)) || null;
      const updatedProfile = this._buildUpdatedProfile(
        botId,
        currentProfile,
        profileData,
      );

      this.profileRepository.upsert(updatedProfile);

      logger.info(`Bot profile updated for ${botId}`, "BotProfileManager");

      // Send update command to sub-controller if bot is online
      await this._sendProfileUpdateCommand(botId, updatedProfile);

      return updatedProfile;
    } catch (error) {
      logger.error(
        `Failed to update bot profile for ${botId}`,
        "BotProfileManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Get all bot profiles for a user
   */
  async getUserBotProfiles(ownerId) {
    try {
      const subscriptions =
        await this.mainController.subscriptionManager.getUserSubscriptions(
          ownerId,
        );
      const profiles = [];

      for (const sub of subscriptions) {
        // Multi-bot support: iterate over bots in sub
        const bots = sub.bots || (sub.botId ? [{ bot_id: sub.botId }] : []);
        for (const bot of bots) {
          const profile = await this.getBotProfile(bot.bot_id || bot.botId);
          if (profile) {
            profiles.push({
              ...profile,
              subscription: sub,
            });
          }
        }
      }

      return profiles;
    } catch (error) {
      logger.error(
        "Failed to get user bot profiles",
        "BotProfileManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Get all bot profiles in a server
   */
  async getServerBotProfiles(serverId) {
    try {
      const subscriptions =
        await this.mainController.subscriptionManager.getServerSubscriptions(
          serverId,
        );
      const profiles = [];

      for (const sub of subscriptions) {
        const bots = sub.bots || (sub.botId ? [{ bot_id: sub.botId }] : []);
        for (const bot of bots) {
          // Filter bots by server ID
          const botServerId =
            bot.server_id || bot.serverId || sub.server_id || sub.serverId;
          if (botServerId !== serverId) continue;

          const profile = await this.getBotProfile(bot.bot_id || bot.botId);
          if (profile) {
            profiles.push({
              ...profile,
              subscription: sub,
            });
          }
        }
      }

      return profiles;
    } catch (error) {
      logger.error(
        "Failed to get server bot profiles",
        "BotProfileManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Delete bot profile
   */
  async deleteBotProfile(botId) {
    try {
      this.profileRepository.deleteByBotId(botId);

      logger.info(`Bot profile deleted for ${botId}`, "BotProfileManager");
    } catch (error) {
      logger.error("Failed to delete bot profile", "BotProfileManager", error);
      throw error;
    }
  }

  /**
   * Clear all temporary channel assignments (startup reset).
   * Ensures all bots are considered in their permanent channel only after a fresh start.
   */
  async clearAllTempChannels() {
    try {
      const result = this.profileRepository.clearAllTempChannels();
      if (result?.changes > 0) {
        logger.info(
          `Cleared temp_channel_id for ${result.changes} bot profile(s)`,
          "BotProfileManager",
        );
      }
    } catch (error) {
      logger.error(
        "Failed to clear all temp channels",
        "BotProfileManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Helper methods for specific updates
   */
  async updateBotName(botId, name) {
    return await this.updateBotProfile(botId, { name });
  }

  async updateBotAvatar(botId, avatarUrl) {
    return await this.updateBotProfile(botId, { avatarUrl });
  }

  async updateBotDescription(botId, description) {
    return await this.updateBotProfile(botId, { description });
  }

  async updateBotActivity(botId, activity) {
    return await this.updateBotProfile(botId, { activity });
  }

  async updatePermChannel(botId, permChannelId) {
    return await this.updateBotProfile(botId, { permChannelId });
  }

  async clearBotProfileFields(botId, fields = []) {
    if (!Array.isArray(fields) || fields.length === 0) {
      return await this.getBotProfile(botId);
    }

    const clearPatch = Object.fromEntries(fields.map((field) => [field, null]));
    return await this.updateBotProfile(botId, clearPatch);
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

      await this.mainController.subControllerManager.sendProfileUpdate(
        botId,
        subscription.serverId || subscription.server_id,
        profile,
      );
    } catch (error) {
      logger.debug(
        "Could not send profile update command",
        "BotProfileManager",
      );
    }
  }

  /**
   * Shutdown the manager
   */
  async shutdown() {
    logger.info("Bot Profile Manager shutdown complete", "BotProfileManager");
  }

  _buildUpdatedProfile(botId, currentProfile, profileData = {}) {
    const now = new Date().toISOString();
    const baseProfile = {
      botId,
      name: currentProfile?.name || "Music Bot",
      avatarUrl: currentProfile?.avatarUrl ?? null,
      bannerUrl: currentProfile?.bannerUrl ?? null,
      statusText: currentProfile?.statusText ?? null,
      activity: currentProfile?.activity ?? null,
      permChannelId: currentProfile?.permChannelId ?? null,
      tempChannelId: currentProfile?.tempChannelId ?? null,
      controlPanelImageUrl: currentProfile?.controlPanelImageUrl ?? null,
      createdAt: currentProfile?.createdAt || now,
      updatedAt: now,
    };

    for (const [field, value] of Object.entries(profileData || {})) {
      if (value === undefined) {
        continue;
      }

      baseProfile[field] = value;
    }

    if (!baseProfile.name || baseProfile.name.trim?.() === "") {
      baseProfile.name = currentProfile?.name || "Music Bot";
    }

    return baseProfile;
  }
}

export default BotProfileManager;
