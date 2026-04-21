import { emojiLine } from "../Utils/emoji.js";

export default {
  name: "loop",
  aliases: ["repeat", "lp", "تكرار", "عيد", "كرر"],
  description: "Toggle loop mode",
  execute: async (message, args, bot) => {
    if (args.length > 1) return;

    const queue = bot.distube.getQueue(message);
    if (!queue) {
      return await message.reply(
        emojiLine(bot, "common.error", "❌", "There is nothing playing!"),
      );
    }

    // 0: Disabled, 1: Song, 2: Queue
    let mode = null;
    switch (args[0]) {
      case "off":
        mode = 0;
        break;
      case "song":
        mode = 1;
        break;
      case "queue":
        mode = 2;
        break;
    }

    if (mode === null) {
      // Toggle Logic: Off -> Song -> Queue -> Off
      mode = queue.repeatMode + 1;
      if (mode > 2) mode = 0;
    }

    mode = queue.setRepeatMode(mode);
    mode = mode ? (mode === 2 ? "Repeat Queue" : "Repeat Song") : "Off";
    await message.reply(
      emojiLine(
        bot,
        "player.loop_queue",
        "🔁",
        `Set repeat mode to \`${mode}\``,
      ),
    );
  },
};
