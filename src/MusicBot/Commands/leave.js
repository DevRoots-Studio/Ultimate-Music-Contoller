import { emojiLine } from "../Utils/emoji.js";

export default {
  name: "leave",
  aliases: ["اطلع"],
  description: "Make the bot leave and return to its permanent channel",
  scope: "global",
  execute: async (message, args, bot) => {
    if (args.length > 0) return;

    const serverId = message.guild.id;
    const userVoiceChannel = message.member?.voice?.channel;

    if (!userVoiceChannel) {
      // return message.reply("❌ | You need to be in a voice channel!");
      return;
    }

    const userChannelId = userVoiceChannel.id;

    // Get all bots for this server
    const serverBots = bot.config.manager.getBotsForServer(serverId);
    if (!serverBots || serverBots.length === 0) {
      return message.reply(
        emojiLine(bot, "common.error", "❌", "No bots available in this server!"),
      );
    }

    // Find the bot assigned to THIS channel as a temp bot
    const targetBot = serverBots.find(
      (b) => b.config.profile.tempChannelId === userChannelId,
    );

    if (!targetBot) {
      return message.reply(
        emojiLine(
          bot,
          "common.error",
          "❌",
          "There is no temporary music bot assigned to your channel!",
        ),
      );
    }

    const profile = targetBot.config.profile;
    const permChannelId = profile.permChannelId;

    // Clear the temp channel from profile (in memory)
    try {
      targetBot.config.profile.tempChannelId = null;

      // Save to the profile service so runtime state and SQL stay aligned
      try {
        if (typeof targetBot.config.manager?.persistBotProfile === "function") {
          await targetBot.config.manager.persistBotProfile(
            targetBot.config.botId,
            { tempChannelId: null },
          );
        }
      } catch (dbError) {
        console.error("Error clearing tempChannelId from database:", dbError);
      }

      // Leave current voice channel
      const queue = targetBot.distube.getQueue(serverId);
      if (queue) {
        await queue.stop();
      }
      await targetBot.distube.voices.leave(message.guild);

      // Return to permanent channel if it exists
      if (permChannelId) {
        try {
          const permChannel =
            await targetBot.client.channels.fetch(permChannelId);
          if (permChannel && permChannel.isVoiceBased()) {
            await targetBot.ensureGuildVoiceReadyForJoin(message.guild);
            await targetBot.distube.voices.join(permChannel);
            message.reply(
              emojiLine(
                targetBot,
                "common.success",
                "✅",
                `**${targetBot.client.user.username}** has returned to its permanent channel!`,
              ),
            );
          } else {
            message.reply(
              emojiLine(
                targetBot,
                "common.success",
                "✅",
                `**${targetBot.client.user.username}** has left the voice channel!`,
              ),
            );
          }
        } catch (error) {
          message.reply(
            emojiLine(
              targetBot,
              "common.success",
              "✅",
              `**${targetBot.client.user.username}** has left the voice channel!`,
            ),
          );
        }
      } else {
        message.reply(
          emojiLine(
            targetBot,
            "common.success",
            "✅",
            `**${targetBot.client.user.username}** has left the voice channel!`,
          ),
        );
      }
    } catch (error) {
      console.error("Error leaving voice channel:", error);
      message.reply(
        emojiLine(
          bot,
          "common.error",
          "❌",
          `Failed to make the bot leave: ${error.message || "Unknown error"}`,
        ),
      );
    }
  },
};
