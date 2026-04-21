import { emojiLine } from "../Utils/emoji.js";

export default {
  name: "stop",
  aliases: ["dc", "disconnect", "توقف", "انهي", "مسح"],
  description: "Stop the music and clear the queue",
  scope: "voice",
  execute: async (message, args, bot) => {
    if (args.length > 0) return;

    const queue = bot.distube.getQueue(message);

    if (!queue) {
      // Even if no queue, force leave if connected
      const voiceConnection = bot.distube.voices.get(message);
      // if (voiceConnection) {
      //   voiceConnection.leave();
      //   return message.reply("👋 | Disconnected!");
      // }
      return await message.reply(
        emojiLine(bot, "common.error", "❌", "There is nothing playing!"),
      );
    }

    queue.stop();
    // optionally leave:
    // bot.distube.voices.leave(message);
    await message.reply(
      emojiLine(
        bot,
        "player.stop",
        "🛑",
        "Stopped the music and cleared the queue!",
      ),
    );
  },
};
