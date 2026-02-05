import { PermissionsBitField } from "discord.js";

export default {
  name: "play",
  aliases: ["p", "شغل"],
  description: "Play a song or playlist",
  scope: "voice",
  execute: async (message, args, bot) => {
    const { channel } = message.member.voice;

    if (!channel) {
      return message.reply("❌ | You need to be in a voice channel!");
    }

    const permissions = channel.permissionsFor(message.client.user);
    if (
      !permissions.has(PermissionsBitField.Flags.Connect) ||
      !permissions.has(PermissionsBitField.Flags.Speak)
    ) {
      return message.reply(
        "❌ | I need permissions to join and speak in your voice channel!",
      );
    }

    const string = args.join(" ");
    if (!string) {
      return message.reply("❌ | Please provide a song URL or name!");
    }

    const searchingMsg = await message.reply(
      `🔍 | Searching for \`${string}\`...`,
    );
    try {
      await bot.distube.play(channel, string, {
        member: message.member,
        textChannel: message.channel,
        message,
      });
    } catch (e) {
      console.error(e);
      await message.reply(`❌ | An error occurred: ${e.message}`);
    } finally {
      await searchingMsg.delete().catch(() => {});
    }
  },
};
