export default {
  name: "shuffle",
  aliases: ["mix", "عشوائي", "shuffle"],
  description: "Shuffle the queue",
  execute: async (message, args, bot) => {
    if (args.length > 0) return;

    const queue = bot.distube.getQueue(message);
    if (!queue) return message.reply("❌ | There is nothing playing!");

    queue.shuffle();
    message.reply("🔀 | Shuffled the queue!");
  },
};
