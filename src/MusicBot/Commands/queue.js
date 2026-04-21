import { emojiText } from "../Utils/emoji.js";

export default {
  name: "queue",
  aliases: ["q", "list", "القائمة", "معلومات"],
  description: "Show the music queue",
  execute: async (message, args, bot) => {
    if (args.length > 0) return;

    const queue = bot.distube.getQueue(message);
    if (!queue) {
      return await message.reply(
        `${emojiText(bot, "common.error", "❌")} | There is nothing playing!`,
      );
    }

    const q = queue.songs
      .map(
        (song, i) =>
          `${i === 0 ? "Playing:" : `${i}.`} ${song.name} - \`${
            song.formattedDuration
          }\``,
      )
      .join("\n");

    // Basic handling for long queues (first 15 songs)
    const qSplitted = q.split("\n").slice(0, 15).join("\n");

    await message.reply(
      `**${emojiText(bot, "player.queue", "📑")} Server Queue**\n${qSplitted}\n${
        queue.songs.length > 15 ? `...and ${queue.songs.length - 15} more` : ""
      }`,
    );
  },
};
