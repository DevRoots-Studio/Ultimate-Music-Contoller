import { emojiLine } from "../Utils/emoji.js";

export default {
  name: "volume",
  aliases: ["v", "vol", "صوت", "ص"],
  description: "Change the volume",
  execute: async (message, args, bot) => {
    if (args.length > 1) return;

    const queue = bot.distube.getQueue(message);
    if (!queue)
      return await message.reply(
        emojiLine(bot, "common.error", "❌", "There is nothing in the queue!"),
      );

    const volume = parseInt(args[0]);
    if (isNaN(volume))
      return await message.reply(
        emojiLine(
          bot,
          "player.volume_up",
          "🔊",
          `Current volume: \`${queue.volume}%\``,
        ),
      );
    if (volume < 0 || volume > 100)
      return await message.reply(
        emojiLine(
          bot,
          "common.error",
          "❌",
          "Please enter a valid number (0 - 100)!",
        ),
      );

    queue.setVolume(volume);
    await message.reply(
      emojiLine(
        bot,
        "player.volume_up",
        "🔊",
        `Volume set to \`${volume}%\``,
      ),
    );
  },
};
