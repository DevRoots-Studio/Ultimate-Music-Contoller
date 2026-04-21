import { emojiLine } from "../Utils/emoji.js";

export default {
  name: "resume",
  aliases: ["unpause", "استئناف", "استمر", "كمل"],
  description: "Resume the paused song",
  execute: async (message, args, bot) => {
    if (args.length > 0) return;

    const queue = bot.distube.getQueue(message);
    if (!queue) {
      return message.reply(
        emojiLine(bot, "common.error", "❌", "There is nothing in the queue!"),
      );
    }
    if (!queue.paused) {
      return message.reply(
        emojiLine(bot, "common.error", "❌", "The music is not paused!"),
      );
    }

    queue.resume();
    await message.reply(
      emojiLine(bot, "player.play", "▶️", "Resumed the music."),
    );
  },
};
