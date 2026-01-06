/**
 * Notification Service
 * Handles sending notifications to users via Discord DMs
 */

import { EmbedBuilder } from "discord.js";
import logger from "../../shared/utils/logger.js";
import Config from "../../config/config.js";

export class NotificationService {
  constructor(mainController) {
    this.mainController = mainController;
    this.client = null;
  }

  /**
   * Initialize notification service
   * @param {Client} client - Discord client
   */
  async initialize(client) {
    this.client = client;
    logger.success("Notification Service initialized", "NotificationService");
  }

  /**
   * Get bot details for embedding
   * @private
   */
  async _getBotDetails(botId) {
    try {
      const user = await this.client.users.fetch(botId).catch(() => null);
      return {
        name: user ? user.username : `Bot (${botId})`,
        avatar: user
          ? user.displayAvatarURL()
          : this.client.user.displayAvatarURL(),
        id: botId,
      };
    } catch {
      return {
        name: `Bot ${botId}`,
        avatar: null,
        id: botId,
      };
    }
  }

  /**
   * Send notification to user
   * @private
   */
  async _sendToUser(userId, embed) {
    try {
      const user = await this.client.users.fetch(userId);
      if (user) {
        await user.send({ embeds: [embed] });
        logger.debug(
          `Notification sent to user ${userId}`,
          "NotificationService"
        );
        return true;
      }
      return false;
    } catch (error) {
      logger.error(
        `Failed to notify user ${userId}`,
        "NotificationService",
        error
      );
      return false;
    }
  }

  /**
   * Notify user about new bot creation
   */
  async notifyBotCreated(botId, ownerId, duration) {
    try {
      const bot = await this._getBotDetails(botId);

      const embed = new EmbedBuilder()
        .setAuthor({ name: "New Bot Activated", iconURL: bot.avatar })
        .setColor(Config.DISCORD.EMBED_COLORS.SUCCESS)
        .setThumbnail(bot.avatar)
        .setDescription(
          `### 🎉 **${bot.name}** is now ready!\n` +
            `Use the dashboard to manage or invite your bot.`
        )
        .addFields(
          { name: "🆔 Bot ID", value: `\`${botId}\``, inline: true },
          { name: "⏰ Duration", value: `\`${duration}\``, inline: true }
        )
        .setTimestamp();

      await this._sendToUser(ownerId, embed);
    } catch (error) {
      logger.error(
        "Failed to send bot created notification",
        "NotificationService",
        error
      );
    }
  }

  /**
   * Notify user about subscription extension
   */
  async notifySubscriptionExtended(botId, ownerId, addedDuration, newEndDate) {
    try {
      const bot = await this._getBotDetails(botId);

      const embed = new EmbedBuilder()
        .setAuthor({ name: "Subscription Extended", iconURL: bot.avatar })
        .setColor(Config.DISCORD.EMBED_COLORS.SUCCESS)
        .setDescription(`Successfully extended **${bot.name}**.`)
        .addFields(
          { name: "⏱️ Added", value: `\`${addedDuration}\``, inline: true },
          {
            name: "📅 New Expiry",
            value: `<t:${Math.floor(new Date(newEndDate).getTime() / 1000)}:D>`,
            inline: true,
          }
        )
        .setTimestamp();

      await this._sendToUser(ownerId, embed);
    } catch (error) {
      logger.error(
        "Failed to send subscription extended notification",
        "NotificationService",
        error
      );
    }
  }

  /**
   * Notify user about subscription expiration
   */
  async notifySubscriptionExpired(botId, ownerId) {
    try {
      const bot = await this._getBotDetails(botId);

      const embed = new EmbedBuilder()
        .setAuthor({ name: "Subscription Expired", iconURL: bot.avatar })
        .setColor(Config.DISCORD.EMBED_COLORS.ERROR)
        .setDescription(`Your subscription for **${bot.name}** has expired.`)
        .addFields(
          { name: "🤖 Bot", value: `${bot.name}`, inline: true },
          { name: "📊 Status", value: "🔴 Stopped", inline: true },
          {
            name: "👉 Action Required",
            value: "Please visit the dashboard to renew.",
            inline: false,
          }
        )
        .setTimestamp()
        .setFooter({ text: "System Notification" });

      await this._sendToUser(ownerId, embed);
    } catch (error) {
      logger.error(
        "Failed to send subscription expired notification",
        "NotificationService",
        error
      );
    }
  }

  /**
   * Notify user about subscription expiring soon
   */
  async notifySubscriptionExpiring(botId, ownerId, timeRemaining) {
    try {
      const bot = await this._getBotDetails(botId);

      const embed = new EmbedBuilder()
        .setAuthor({ name: "Subscription Expiring Soon", iconURL: bot.avatar })
        .setColor(Config.DISCORD.EMBED_COLORS.WARNING)
        .setDescription(
          `Subscription for **${bot.name}** ends in **${timeRemaining}**.`
        )
        .addFields(
          { name: "🤖 Bot", value: `${bot.name}`, inline: true },
          { name: "⏳ Time Left", value: `\`${timeRemaining}\``, inline: true }
        )
        .setTimestamp()
        .setFooter({ text: "Please renew soon to avoid interruption" });

      await this._sendToUser(ownerId, embed);
    } catch (error) {
      logger.error(
        "Failed to send subscription expiring notification",
        "NotificationService",
        error
      );
    }
  }

  /**
   * Notify user about bot removal
   */
  async notifyBotRemoved(botId, ownerId) {
    try {
      const bot = await this._getBotDetails(botId);

      const embed = new EmbedBuilder()
        .setAuthor({ name: "Bot Service Terminated", iconURL: bot.avatar })
        .setColor(Config.DISCORD.EMBED_COLORS.DEFAULT)
        .setDescription(`**${bot.name}** has been removed from the system.`)
        .setTimestamp();

      await this._sendToUser(ownerId, embed);
    } catch (error) {
      logger.error(
        "Failed to send bot removed notification",
        "NotificationService",
        error
      );
    }
  }

  /**
   * Shutdown the service
   */
  async shutdown() {
    logger.info(
      "Notification Service shutdown complete",
      "NotificationService"
    );
  }
}

export default NotificationService;
