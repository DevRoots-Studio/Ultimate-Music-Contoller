import {
  Colors,
  ContainerBuilder,
  TextDisplayBuilder,
  MediaGalleryBuilder,
  MessageFlags,
} from "discord.js";
import logger from "../../shared/utils/logger.js";
import Config from "../../config/config.js";

export class NotificationService {
  constructor(mainController) {
    this.mainController = mainController;
    this.client = null;
  }

  async initialize(client) {
    this.client = client;
    logger.success("Notification Service initialized", "NotificationService");
  }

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

  async _sendToUser(userId, container) {
    try {
      const user = await this.client.users.fetch(userId);
      if (!user) return false;

      await user.send({
        components: [container],
        flags: MessageFlags.IsComponentsV2,
      });

      logger.debug(
        `Notification sent to user ${userId}`,
        "NotificationService",
      );
      return true;
    } catch (error) {
      logger.error(
        `Failed to notify user ${userId}`,
        "NotificationService",
        error,
      );
      return false;
    }
  }

  async notifyBotCreated(botId, ownerId, duration) {
    try {
      const bot = await this._getBotDetails(botId);

      const container = new ContainerBuilder()
        .setAccentColor(Colors.Green)
        .addMediaGalleryComponents(
          new MediaGalleryBuilder().addItems({
            media: { url: bot.avatar },
          }),
        )
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            `# 🎉 New Bot Activated\n**${bot.name}** is now ready!\nUse the dashboard to manage or invite your bot.`,
          ),
          new TextDisplayBuilder().setContent(
            `**Bot ID:** \`${botId}\`\n**Duration:** \`${duration}\``,
          ),
        );

      await this._sendToUser(ownerId, container);
    } catch (error) {
      logger.error(
        "Failed to send bot created notification",
        "NotificationService",
        error,
      );
    }
  }

  async notifySubscriptionExtended(botId, ownerId, addedDuration, newEndDate) {
    try {
      const bot = await this._getBotDetails(botId);
      const ts = Math.floor(new Date(newEndDate).getTime() / 1000);

      const container = new ContainerBuilder()
        .setAccentColor(Colors.Green)
        .addMediaGalleryComponents(
          new MediaGalleryBuilder().addItems({
            media: { url: bot.avatar },
          }),
        )
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            `# ✅ Subscription Extended\nSuccessfully extended **${bot.name}**.`,
          ),
          new TextDisplayBuilder().setContent(
            `**Added:** \`${addedDuration}\`\n**New Expiry:** <t:${ts}:D>`,
          ),
        );

      await this._sendToUser(ownerId, container);
    } catch (error) {
      logger.error(
        "Failed to send subscription extended notification",
        "NotificationService",
        error,
      );
    }
  }

  async notifySubscriptionExpired(botId, ownerId) {
    try {
      const bot = await this._getBotDetails(botId);

      const container = new ContainerBuilder()
        .setAccentColor(Colors.Red)
        .addMediaGalleryComponents(
          new MediaGalleryBuilder().addItems({
            media: { url: bot.avatar },
          }),
        )
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            `# ❌ Subscription Expired\nYour subscription for **${bot.name}** has expired.`,
          ),
          new TextDisplayBuilder().setContent(
            `**Status:** 🔴 Stopped\nPlease visit the dashboard to renew.`,
          ),
        );

      await this._sendToUser(ownerId, container);
    } catch (error) {
      logger.error(
        "Failed to send subscription expired notification",
        "NotificationService",
        error,
      );
    }
  }

  async notifySubscriptionExpiring(botId, ownerId, timeRemaining) {
    try {
      const bot = await this._getBotDetails(botId);

      const container = new ContainerBuilder()
        .setAccentColor(Colors.Yellow)
        .addMediaGalleryComponents(
          new MediaGalleryBuilder().addItems({
            media: { url: bot.avatar },
          }),
        )
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            `# ⚠️ Subscription Expiring Soon\nSubscription for **${bot.name}** ends in **${timeRemaining}**.`,
          ),
          new TextDisplayBuilder().setContent(
            `**Time Left:** \`${timeRemaining}\`\nPlease renew soon to avoid interruption.`,
          ),
        );

      await this._sendToUser(ownerId, container);
    } catch (error) {
      logger.error(
        "Failed to send subscription expiring notification",
        "NotificationService",
        error,
      );
    }
  }

  async notifyBotRemoved(botId, ownerId) {
    try {
      const bot = await this._getBotDetails(botId);

      const container = new ContainerBuilder()
        .setAccentColor(Colors.Grey)
        .addMediaGalleryComponents(
          new MediaGalleryBuilder().addItems({
            media: { url: bot.avatar },
          }),
        )
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            `# 🗑️ Bot Service Terminated\n**${bot.name}** has been removed from the system.`,
          ),
        );

      await this._sendToUser(ownerId, container);
    } catch (error) {
      logger.error(
        "Failed to send bot removed notification",
        "NotificationService",
        error,
      );
    }
  }

  async shutdown() {
    logger.info(
      "Notification Service shutdown complete",
      "NotificationService",
    );
  }
}

export default NotificationService;
