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
import { emojiText } from "../Utils/emoji.js";

export default {
  name: "nowplaying",
  aliases: ["np", "الان", "حاليا", "هسا"],
  description: "Show current song",
  execute: async (message, args, bot) => {
    if (args.length > 0) return;

    const queue = bot.distube.getQueue(message);
    if (!queue) {
      return await message.reply(
        `${emojiText(bot, "common.error", "❌")} | There is nothing playing!`,
      );
    }

    const song = queue.songs[0];

    const container = new ContainerBuilder()
      .setAccentColor(Colors.Aqua)
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `## ${emojiText(bot, "player.now_playing", "🎵")} ${song.name}`,
        ),
      )
      .addMediaGalleryComponents(
        new MediaGalleryBuilder().addItems({
          media: { url: song.thumbnail },
        }),
      )
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `${emojiText(bot, "player.user", "👤")} **Requested by:** ${song.user}\n` +
            `${emojiText(bot, "player.duration", "⏱️")} **Duration:** \`${queue.formattedCurrentTime} / ${song.formattedDuration}\`\n` +
            `${emojiText(bot, "player.volume_up", "🔊")} **Volume:** \`${queue.volume}%\`\n` +
            `${emojiText(bot, "player.loop_queue", "🔁")} Repeat: \`${
              queue.repeatMode
                ? queue.repeatMode === 2
                  ? "Queue"
                  : "Song"
                : "Off"
            }\` | ${emojiText(bot, "player.autoplay", "🤖")} Autoplay: \`${queue.autoplay ? "On" : "Off"}\``,
        ),
      );
    await message.reply({
      components: [container],
      flags: MessageFlags.IsComponentsV2,
    });
  },
};
