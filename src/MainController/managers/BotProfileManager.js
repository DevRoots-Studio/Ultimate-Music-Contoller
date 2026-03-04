/**
 * Bot Profile Manager
 * Handles bot customization (avatar, name, description, banner, etc.)
 * Updated for SQLite and Multi-Bot system
 */

import DatabaseService from "../../shared/database/DatabaseService.js";
import SQLiteService from "../../shared/database/SQLiteService.js";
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
   * Get bot profile. SQL (bot_profiles) is the single source of truth.
   * JSON fallback is legacy only when SQL has no row (e.g. migration period).
   * @param {string} botId - Bot client ID
   * @returns {Promise<Object|null>} Bot profile or null
   */
  async getBotProfile(botId) {
    try {
      if (SQLiteService.initialized) {
        const profile = SQLiteService.get(
          "SELECT * FROM bot_profiles WHERE bot_id = ?",
          [botId],
        );
        if (profile) {
          return {
            botId: profile.bot_id,
            name: profile.name,
            avatarUrl: profile.avatar_url,
            bannerUrl: profile.banner_url,
            statusText: profile.status_text,
            activity: profile.activity,
            permChannelId: profile.perm_channel_id,
            tempChannelId: profile.temp_channel_id,
            controlPanelImageUrl: profile.control_panel_image_url,
            createdAt: profile.created_at,
            updatedAt: profile.updated_at,
          };
        }
        // SQL is source of truth; optional legacy fallback below (TODO: remove when migration complete)
      }

      const useJsonFallback =
        this.mainController.config?.useJsonProfileFallback !== false;
      if (!useJsonFallback) return null;

      const profiles =
        (await DatabaseService.get("subscriptions", "botProfiles")) || {};
      return profiles[botId] || null;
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
      const currentProfile = (await this.getBotProfile(botId)) || {
        botId,
        createdAt: new Date().toISOString(),
      };

      const updatedProfile = {
        ...currentProfile,
        ...profileData,
        updatedAt: new Date().toISOString(),
      };

      if (SQLiteService.initialized) {
        SQLiteService.run(
          `INSERT INTO bot_profiles (
            bot_id, name, avatar_url, banner_url, status_text, 
            activity, perm_channel_id, temp_channel_id, 
            control_panel_image_url, updated_at, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(bot_id) DO UPDATE SET
            name = COALESCE(excluded.name, name),
            avatar_url = COALESCE(excluded.avatar_url, avatar_url),
            banner_url = COALESCE(excluded.banner_url, banner_url),
            status_text = COALESCE(excluded.status_text, status_text),
            activity = COALESCE(excluded.activity, activity),
            perm_channel_id = COALESCE(excluded.perm_channel_id, perm_channel_id),
            temp_channel_id = COALESCE(excluded.temp_channel_id, temp_channel_id),
            control_panel_image_url = COALESCE(excluded.control_panel_image_url, control_panel_image_url),
            updated_at = excluded.updated_at`,
          [
            botId,
            updatedProfile.name || "Music Bot",
            updatedProfile.avatarUrl || null,
            updatedProfile.bannerUrl || null,
            updatedProfile.statusText || null,
            updatedProfile.activity || null,
            updatedProfile.permChannelId || null,
            updatedProfile.tempChannelId || null,
            updatedProfile.controlPanelImageUrl || null,
            updatedProfile.updatedAt,
            updatedProfile.createdAt,
          ],
        );
      }

      // Parallel update to JSON for backward compatibility
      const jsonProfiles =
        (await DatabaseService.get("subscriptions", "botProfiles")) || {};
      jsonProfiles[botId] = updatedProfile;
      await DatabaseService.set("subscriptions", "botProfiles", jsonProfiles);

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
      if (SQLiteService.initialized) {
        SQLiteService.run("DELETE FROM bot_profiles WHERE bot_id = ?", [botId]);
      }

      const backupToJson =
        this.mainController.config?.backupProfilesToJson !== false;
      if (backupToJson) {
        const profiles =
          (await DatabaseService.get("subscriptions", "botProfiles")) || {};
        delete profiles[botId];
        await DatabaseService.set("subscriptions", "botProfiles", profiles);
      }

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
      if (SQLiteService.initialized) {
        const result = SQLiteService.run(
          "UPDATE bot_profiles SET temp_channel_id = NULL WHERE temp_channel_id IS NOT NULL",
        );
        if (result?.changes > 0) {
          logger.info(
            `Cleared temp_channel_id for ${result.changes} bot profile(s)`,
            "BotProfileManager",
          );
        }
      }

      const backupToJson =
        this.mainController.config?.backupProfilesToJson !== false;
      if (backupToJson) {
        const jsonProfiles =
          (await DatabaseService.get("subscriptions", "botProfiles")) || {};
        let cleared = 0;
        for (const botId of Object.keys(jsonProfiles)) {
          if (jsonProfiles[botId].tempChannelId != null) {
            jsonProfiles[botId].tempChannelId = null;
            jsonProfiles[botId].updatedAt = new Date().toISOString();
            cleared++;
          }
        }
        if (cleared > 0) {
          await DatabaseService.set("subscriptions", "botProfiles", jsonProfiles);
          logger.info(
            `Cleared tempChannelId in JSON for ${cleared} bot profile(s)`,
            "BotProfileManager",
          );
        }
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
}

export default BotProfileManager;
