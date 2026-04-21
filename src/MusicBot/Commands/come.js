import { PermissionsBitField } from "discord.js";
import { emojiLine } from "../Utils/emoji.js";

export default {
  name: "come",
  aliases: ["join", "تعال"],
  description: "Make an available bot join your voice channel",
  scope: "global",
  execute: async (message, args, bot) => {
    if (args.length > 0) return;

    // Check if user is in a voice channel
    const userVoiceChannel = message.member?.voice?.channel;
    if (!userVoiceChannel) {
      // return message.reply("❌ | You need to be in a voice channel!");
      return;
    }

    // Check bot permissions in the voice channel
    const permissions = userVoiceChannel.permissionsFor(message.client.user);
    if (
      !permissions.has(PermissionsBitField.Flags.Connect) ||
      !permissions.has(PermissionsBitField.Flags.Speak)
    ) {
      return message.reply(
        emojiLine(
          bot,
          "common.error",
          "❌",
          "I need permissions to join and speak in your voice channel!",
        ),
      );
    }

    const serverId = message.guild.id;
    const userChannelId = userVoiceChannel.id;

    // Get all bots for this server
    const serverBots = bot.config.manager.getBotsForServer(serverId);
    if (!serverBots || serverBots.length === 0) {
      return message.reply(
        emojiLine(bot, "common.error", "❌", "No bots available in this server!"),
      );
    }

    // Check if ANY bot is already in the user's channel (perm, or temp only if actually in that channel)
    let botAlreadyInChannel = null;
    for (const b of serverBots) {
      const profile = b.config.profile;
      if (profile.permChannelId === userChannelId) {
        botAlreadyInChannel = b;
        break;
      }
      if (profile.tempChannelId === userChannelId) {
        const guild = b.client.guilds.cache.get(serverId);
        const botVoiceChannelId = guild?.members?.me?.voice?.channelId;
        if (botVoiceChannelId === userChannelId) {
          botAlreadyInChannel = b;
          break;
        }
        // Stale: profile says temp but bot is not in this channel; clear and continue
        b.config.profile.tempChannelId = null;
        try {
          if (typeof b.config.manager?.persistBotProfile === "function") {
            await b.config.manager.persistBotProfile(b.config.botId, {
              tempChannelId: null,
            });
          }
        } catch {
          /* ignore */
        }
      }
    }

    if (botAlreadyInChannel) {
      return message.reply(
        emojiLine(
          bot,
          "common.error",
          "❌",
          `There is already a bot (**${botAlreadyInChannel.client.user.username}**) assigned to your channel!`,
        ),
      );
    }

    // Find the most suitable bot
    let selectedBot = null;

    for (const musicBot of serverBots) {
      const profile = musicBot.config.profile;
      const permChannelId = profile.permChannelId;

      // Skip if bot doesn't have a permanent channel
      if (!permChannelId) {
        continue;
      }

      // Get the permanent channel
      let permChannel;
      try {
        permChannel = await musicBot.client.channels.fetch(permChannelId);
      } catch (error) {
        continue; // Skip if channel not found
      }

      // Check if permanent channel has users (excluding bots)
      const permChannelHasUsers =
        permChannel &&
        permChannel.members &&
        permChannel.members.filter((m) => !m.user.bot).size > 0;

      if (permChannelHasUsers) {
        // Bot is busy in its permanent channel, skip
        continue;
      }

      // Check if bot has a temp channel with users
      const tempChannelId = profile.tempChannelId;
      if (tempChannelId) {
        let tempChannel;
        try {
          tempChannel = await musicBot.client.channels.fetch(tempChannelId);
        } catch (error) {
          // Temp channel doesn't exist anymore, this bot is available
        }

        if (tempChannel && tempChannel.members) {
          const tempChannelHasUsers =
            tempChannel.members.filter((m) => !m.user.bot).size > 0;
          if (tempChannelHasUsers) {
            // Bot is busy in temp channel, skip
            continue;
          }
        }
      }

      // This bot is available!
      selectedBot = musicBot;
      break;
    }

    if (!selectedBot) {
      return message.reply(
        emojiLine(
          bot,
          "common.error",
          "❌",
          "No available bots right now. All bots are busy in their channels!",
        ),
      );
    }

    // Move the selected bot to user's voice channel
    try {
      // IMPORTANT: Fetch the channel using the selected bot's client to avoid cross-client errors
      const targetChannel =
        await selectedBot.client.channels.fetch(userChannelId);

      if (!targetChannel || !targetChannel.isVoiceBased()) {
        return message.reply(
          emojiLine(
            bot,
            "common.error",
            "❌",
            "Failed to access the voice channel!",
          ),
        );
      }

      // CRITICAL: Set tempChannelId BEFORE joining so voiceStateUpdate sees it
      selectedBot.config.profile.tempChannelId = userChannelId;

      // Join the channel (this triggers voiceStateUpdate immediately)
      await selectedBot.ensureGuildVoiceReadyForJoin(message.guild);
      await selectedBot.distube.voices.join(targetChannel);

      // Save to the profile service so runtime state and SQL stay aligned
      try {
        if (
          typeof selectedBot.config.manager?.persistBotProfile === "function"
        ) {
          await selectedBot.config.manager.persistBotProfile(
            selectedBot.config.botId,
            { tempChannelId: userChannelId },
          );
        }
      } catch (dbError) {
        console.error("Error saving tempChannelId to database:", dbError);
      }

      message.reply(
        emojiLine(
          selectedBot,
          "common.success",
          "✅",
          `**${selectedBot.client.user.username}** has joined your voice channel!`,
        ),
      );
    } catch (error) {
      console.error("Error joining voice channel:", error);
      message.reply(
        emojiLine(
          bot,
          "common.error",
          "❌",
          `Failed to join voice channel: ${error.message || "Unknown error"}`,
        ),
      );
    }
  },
};
