import { emojiLine } from "../Utils/emoji.js";

export default {
  name: "skip",
  aliases: ["s", "next", "تخطي"],
  description: "Skip the current song",
  scope: "voice",
  execute: async (message, args, bot) => {
    if (args.length > 0) return;

    const queue = bot.distube.getQueue(message);
    if (!queue) {
      return await message.reply(
        emojiLine(bot, "common.error", "❌", "There is nothing in the queue!"),
      );
    }

    try {
      if (queue.songs.length === 1 && !queue.autoplay) {
        queue.stop();
        return await message.reply(
          emojiLine(
            bot,
            "player.stop",
            "🛑",
            "No more songs in queue, stopping.",
          ),
        );
      }

      const song = await queue.skip();
      await message.reply(
        emojiLine(
          bot,
          "player.skip",
          "⏭️",
          `Skipped! Now playing:\n${song.name}`,
        ),
      );
    } catch (e) {
      await message.reply(emojiLine(bot, "common.error", "❌", e.message));
    }
  },
};
