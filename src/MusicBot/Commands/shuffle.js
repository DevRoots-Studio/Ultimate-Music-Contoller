import { emojiLine } from "../Utils/emoji.js";

export default {
  name: "shuffle",
  aliases: ["mix", "عشوائي"],
  description: "Shuffle the queue",
  execute: async (message, args, bot) => {
    if (args.length > 0) return;

    const queue = bot.distube.getQueue(message);
    if (!queue) {
      return await message.reply(
        emojiLine(bot, "common.error", "❌", "There is nothing playing!"),
      );
    }

    queue.shuffle();
    await message.reply(
      emojiLine(bot, "player.shuffle", "🔀", "Shuffled the queue!"),
    );
  },
};
