import { emojiLine } from "../Utils/emoji.js";

export default {
  name: "pause",
  aliases: ["وقف"],
  description: "Pause the current song",
  execute: async (message, args, bot) => {
    if (args.length > 0) return;

    const queue = bot.distube.getQueue(message);
    if (!queue) {
      return message.reply(
        emojiLine(bot, "common.error", "❌", "There is nothing in the queue!"),
      );
    }
    if (queue.paused) {
      return message.reply(
        emojiLine(bot, "common.error", "❌", "The music is already paused!"),
      );
    }

    queue.pause();
    message.reply(emojiLine(bot, "player.pause", "⏸️", "Paused the music."));
  },
};
