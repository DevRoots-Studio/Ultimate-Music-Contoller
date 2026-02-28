import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  TextDisplayBuilder,
  MediaGalleryBuilder,
  SeparatorBuilder,
  Colors,
  MessageFlags,
} from "discord.js";

export default {
  name: "nowplaying",
  aliases: ["np", "الان", "حاليا", "هسا"],
  description: "Show current song",
  execute: async (message, args, bot) => {
    if (args.length > 0) return;

    const queue = bot.distube.getQueue(message);
    if (!queue) return await message.reply("❌ | There is nothing playing!");

    const song = queue.songs[0];

    const container = new ContainerBuilder()
      .setAccentColor(Colors.Blue)
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(`## 🎵 ${song.name}`),
      )
      .addMediaGalleryComponents(
        new MediaGalleryBuilder().addItems({
          media: { url: song.thumbnail },
        }),
      )
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `👤 **Requested by:** ${song.user}\n` +
            `⏱️ **Duration:** \`${queue.formattedCurrentTime} / ${song.formattedDuration}\`\n` +
            `🔊 **Volume:** \`${queue.volume}%\`\n` +
            `Repeat: \`${
              queue.repeatMode
                ? queue.repeatMode === 2
                  ? "Queue"
                  : "Song"
                : "Off"
            }\` | Autoplay: \`${queue.autoplay ? "On" : "Off"}\``,
        ),
      );
    await message.reply({
      components: [container],
      flags: MessageFlags.IsComponentsV2,
    });
  },
};
