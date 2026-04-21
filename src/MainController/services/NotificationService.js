import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Colors,
  ContainerBuilder,
  MediaGalleryBuilder,
  MessageFlags,
  TextDisplayBuilder,
} from "discord.js";
import logger from "../../shared/utils/logger.js";
import Config from "../../config/config.js";
import { NOTIFICATION_EVENT_TYPES } from "../../shared/utils/constants.js";
import NotificationRepository from "../../shared/database/repositories/NotificationRepository.js";
import {
  buildBotInvite,
  resolveInviteRecipientUserIds,
} from "../../shared/utils/botInvite.js";

function truncate(value, maxLength) {
  if (!value) {
    return "";
  }

  return value.length > maxLength
    ? `${value.slice(0, maxLength - 1)}…`
    : value;
}

function chunkButtons(items, size = 5) {
  const chunks = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

export class NotificationService {
  constructor(mainController) {
    this.mainController = mainController;
    this.client = null;
    this.notificationRepository = new NotificationRepository();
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

  /**
   * Optionally persist a notification to the notifications table (for future dashboard views).
   * @private
   */
  async _persistNotification(type, payload, options = {}) {
    try {
      const db = this.mainController?.sqliteService;
      if (!db?.initialized || !db.tableExists?.("notifications")) return;
      this.notificationRepository.create({
        type,
        userId: payload.user_id ?? null,
        ownerId: payload.owner_id ?? null,
        subscriptionId: payload.subscription_id ?? null,
        botId: payload.bot_id ?? null,
        serverId: payload.server_id ?? null,
        details: payload.details ?? null,
        status: options.status ?? "sent",
        failureReason: options.failureReason ?? null,
      });
    } catch (e) {
      logger.debug(
        `Persist notification skipped: ${e?.message}`,
        "NotificationService",
      );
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

  async notifySubscriptionFrozen(botId, ownerId) {
    try {
      const bot = await this._getBotDetails(botId);

      const container = new ContainerBuilder()
        .setAccentColor(Colors.Blue)
        .addMediaGalleryComponents(
          new MediaGalleryBuilder().addItems({
            media: { url: bot.avatar },
          }),
        )
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            `# 🧊 Subscription Frozen\nYour subscription for **${bot.name}** has been frozen.`,
          ),
          new TextDisplayBuilder().setContent(
            "Bots have been stopped and remaining time will resume when you unfreeze.",
          ),
        );

      await this._sendToUser(ownerId, container);
      await this._persistNotification(
        NOTIFICATION_EVENT_TYPES.SUBSCRIPTION_FROZEN,
        {
          owner_id: ownerId,
          bot_id: botId,
        },
      );
    } catch (error) {
      logger.error(
        "Failed to send subscription frozen notification",
        "NotificationService",
        error,
      );
    }
  }

  async notifySubscriptionUnfrozen(botId, ownerId, newEndDate) {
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
            `# 🔓 Subscription Unfrozen\nYour subscription for **${bot.name}** has been resumed.`,
          ),
          new TextDisplayBuilder().setContent(
            `**New Expiry:** <t:${ts}:D>\nBots are now allowed to run again.`,
          ),
        );

      await this._sendToUser(ownerId, container);
      await this._persistNotification(
        NOTIFICATION_EVENT_TYPES.SUBSCRIPTION_UNFROZEN,
        {
          owner_id: ownerId,
          bot_id: botId,
          details: { newEndDate },
        },
      );
    } catch (error) {
      logger.error(
        "Failed to send subscription unfrozen notification",
        "NotificationService",
        error,
      );
    }
  }

  async notifySubscriptionCancelled(botId, ownerId) {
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
            `# 🚫 Subscription Cancelled\nYour subscription for **${bot.name}** has been cancelled.`,
          ),
          new TextDisplayBuilder().setContent(
            "Bots in this subscription have been stopped. Contact support if this is unexpected.",
          ),
        );

      await this._sendToUser(ownerId, container);
      await this._persistNotification(
        NOTIFICATION_EVENT_TYPES.SUBSCRIPTION_CANCELLED,
        { owner_id: ownerId, bot_id: botId },
      );
    } catch (error) {
      logger.error(
        "Failed to send subscription cancelled notification",
        "NotificationService",
        error,
      );
    }
  }

  async notifyCodeCreated(creatorId, data) {
    try {
      const { code, duration, maxUses, maxBotsPerUse, note } = data;
      const container = new ContainerBuilder()
        .setAccentColor(Colors.Green)
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent("## License code created"),
          new TextDisplayBuilder().setContent(
            `**Code:** \`${code}\`\n**Duration:** \`${duration}\`\n**Max uses:** \`${maxUses}\`\n**Bots per use:** \`${maxBotsPerUse || 1}\`\n**Note:** ${note || "None"}`,
          ),
        );
      await this._sendToUser(creatorId, container);
    } catch (error) {
      logger.error(
        "Failed to send code created notification",
        "NotificationService",
        error,
      );
    }
  }

  async notifyCodeExhausted(code, creatorId) {
    try {
      const container = new ContainerBuilder()
        .setAccentColor(Colors.Yellow)
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent("## License code exhausted"),
          new TextDisplayBuilder().setContent(
            `Code \`${code}\` has reached its maximum number of uses and is no longer redeemable.`,
          ),
        );
      await this._sendToUser(creatorId, container);
      await this._persistNotification(NOTIFICATION_EVENT_TYPES.CODE_EXHAUSTED, {
        user_id: creatorId,
        details: { code },
      });
    } catch (error) {
      logger.error(
        "Failed to send code exhausted notification",
        "NotificationService",
        error,
      );
    }
  }

  async notifyCodeRedeemFailed(userId, reason, code) {
    try {
      const container = new ContainerBuilder()
        .setAccentColor(Colors.Red)
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent("## Redemption failed"),
          new TextDisplayBuilder().setContent(
            `Your attempt to redeem code \`${code}\` could not be completed.\n**Reason:** ${reason}`,
          ),
        );
      await this._sendToUser(userId, container);
    } catch (error) {
      logger.error(
        "Failed to send code redeem failed notification",
        "NotificationService",
        error,
      );
    }
  }

  /**
   * Centralized stock alert: DM all system owners (replaces TokenStockService direct DMs).
   * @param {string} type - e.g. "LOW_STOCK", "TOKEN_BROKEN" / "LOW_HEALTH"
   * @param {Object} data - e.g. { available }, { invalidCount }
   */
  async notifyStockAlert(type, data) {
    try {
      const config = this.mainController?.config;
      const owners = config?.PERMISSIONS?.OWNER_IDS || [];
      if (owners.length === 0) return;

      let message = "";
      if (type === "LOW_STOCK") {
        message = `⚠️ **Low Token Stock Alert**\nOnly \`${data.available}\` tokens left in stock pool. Please add more!`;
      } else if (type === "LOW_HEALTH" || type === "TOKEN_BROKEN") {
        message = `⚠️ **Token Health Alert**\nFound \`${data.invalidCount}\` invalid tokens in stock. They have been disabled.`;
      } else {
        message = `⚠️ **Stock Alert**\nType: \`${type}\`\n\`\`\`${JSON.stringify(data)}\`\`\``;
      }

      const container = new ContainerBuilder()
        .setAccentColor(Colors.Yellow)
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent("## Stock / Token Alert"),
          new TextDisplayBuilder().setContent(message),
        );

      for (const ownerId of owners) {
        await this._sendToUser(ownerId, container).catch(() => {});
      }
    } catch (error) {
      logger.error("Failed to send stock alert", "NotificationService", error);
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

  /**
   * Send a log message to a specific Discord channel based on category
   */
  async logToDiscord(category, logData) {
    try {
      if (!this.client || !this.mainController.sqliteService.initialized)
        return;

      // 1. Get channel settings
      const setting = this.mainController.sqliteService.get(
        "SELECT * FROM log_channel_settings WHERE category = ?",
        [category],
      );

      if (!setting || !setting.is_enabled || setting.channel_id === "none") {
        return;
      }

      const channel = await this.client.channels
        .fetch(setting.channel_id)
        .catch(() => null);
      if (!channel) return;

      // 2. Format Embed based on category and status
      const color = logData.status === "success" ? Colors.Blue : Colors.Red;
      const emoji = logData.status === "success" ? "✅" : "❌";

      const container = new ContainerBuilder()
        .setAccentColor(color)
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            `### ${emoji} System Audit: ${category.toUpperCase()}`,
          ),
          new TextDisplayBuilder().setContent(
            `**Action:** ${logData.action}\n` +
              `**User:** ${logData.userId ? `<@${logData.userId}>` : "`System`"}\n` +
              `**Target:** ${logData.botId ? `Bot <@${logData.botId}>` : logData.serverId ? `Server \`${logData.serverId}\`` : "`N/A`"}\n` +
              `**Time:** <t:${Math.floor(new Date(logData.timestamp).getTime() / 1000)}:F>`,
          ),
        );

      if (logData.details && Object.keys(logData.details).length > 0) {
        container.addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            "```json\n" + JSON.stringify(logData.details, null, 2) + "\n```",
          ),
        );
      }

      await channel.send({
        components: [container],
        flags: MessageFlags.IsComponentsV2,
      });
    } catch (error) {
      logger.error(
        `Failed to log to Discord [${category}]`,
        "NotificationService",
        error,
      );
    }
  }

  async notifyBotInvitesReady({
    recipientUserIds,
    subscriptionId,
    guildId,
    botIds,
    actorUserId = null,
    source = "subscription_bot_provision",
  }) {
    try {
      const recipients = [...new Set((recipientUserIds || []).filter(Boolean))];
      const uniqueBotIds = [...new Set((botIds || []).filter(Boolean))];
      if (recipients.length === 0 || uniqueBotIds.length === 0) {
        return;
      }

      const subscription =
        await this.mainController.subscriptionManager?.getSubscription(
          subscriptionId,
        );
      const ownerUserId =
        subscription?.owner_id || subscription?.ownerId || null;
      const resolvedRecipients = resolveInviteRecipientUserIds({
        ownerUserId,
        actorUserId,
      }).filter((userId) => recipients.includes(userId));
      const finalRecipients =
        resolvedRecipients.length > 0 ? resolvedRecipients : recipients;
      const botDetails = await Promise.all(
        uniqueBotIds.map(async (botId) => {
          const invite =
            await this.mainController.inviteService?.getBotInvite(botId);
          const bot = await this._getBotDetails(botId);
          return {
            ...bot,
            name: invite?.botName || bot.name,
            subscriptionId: invite?.subscriptionId || subscriptionId,
            guildId: invite?.guildId || guildId || null,
            inviteUrl:
              invite?.inviteUrl ||
              buildBotInvite({ botId, guildId: invite?.guildId || guildId }),
          };
        }),
      );
      const botList = botDetails
        .map((bot) => `• **${bot.name}** — \`${bot.id}\``)
        .join("\n");

      for (const recipientUserId of finalRecipients) {
        const container = new ContainerBuilder()
          .setAccentColor(Colors.Green)
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent("## Bot Invite Links Ready"),
            new TextDisplayBuilder().setContent(
              `**Subscription:** \`${subscriptionId}\`\n**Target Guild:** \`${guildId}\`\n**Provisioned Bots:** \`${botDetails.length}\`\n**Source:** \`${source}\``,
            ),
            new TextDisplayBuilder().setContent(botList),
            new TextDisplayBuilder().setContent(
              "Use the invite buttons below to add each bot to the assigned home guild.",
            ),
          );

        for (const buttonChunk of chunkButtons(botDetails)) {
          container.addActionRowComponents(
            new ActionRowBuilder().addComponents(
              ...buttonChunk.map((bot) =>
                new ButtonBuilder()
                  .setStyle(ButtonStyle.Link)
                  .setLabel(`Invite ${truncate(bot.name, 60)}`)
                  .setURL(bot.inviteUrl),
              ),
            ),
          );
        }

        const delivered = await this._sendToUser(recipientUserId, container);
        await this._persistNotification(
          NOTIFICATION_EVENT_TYPES.BOT_INVITES_READY,
          {
            user_id: recipientUserId,
            owner_id: ownerUserId,
            subscription_id: subscriptionId,
            server_id: guildId,
            details: {
              actorUserId,
              source,
              botIds: botDetails.map((bot) => bot.id),
              invites: botDetails.map((bot) => ({
                botId: bot.id,
                botName: bot.name,
                inviteUrl: bot.inviteUrl,
                subscriptionId: bot.subscriptionId,
                guildId: bot.guildId,
              })),
            },
          },
          {
            status: delivered ? "sent" : "failed",
            failureReason: delivered ? null : "DM delivery failed",
          },
        );
      }

      await this.mainController.auditManager?.log({
        category: "high",
        action: "Bot Invite Links Sent",
        userId: actorUserId,
        serverId: guildId,
        details: {
          subscriptionId,
          actorUserId,
          source,
          recipientUserIds: finalRecipients,
          botIds: botDetails.map((bot) => bot.id),
          expectedGuildId: guildId,
          actualGuildId: null,
        },
      });
    } catch (error) {
      logger.error(
        "Failed to send bot invite notifications",
        "NotificationService",
        error,
      );
    }
  }

  async listRecentNotifications(limit = 10, type = null) {
    const db = this.mainController?.sqliteService;
    if (!db?.initialized) return [];
    return this.notificationRepository.listRecent(limit, type);
  }

  async clearNotifications(type = null) {
    const db = this.mainController?.sqliteService;
    if (!db?.initialized) return 0;

    const result = this.notificationRepository.clearAll(type);
    logger.info(
      `Cleared notifications${type ? ` for type ${type}` : ""}: ${result.changes}`,
      "NotificationService",
    );
    return result.changes;
  }

  async shutdown() {
    logger.info(
      "Notification Service shutdown complete",
      "NotificationService",
    );
  }
}

export default NotificationService;
