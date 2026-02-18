export default {
  name: "shuffle",
  aliases: ["mix", "عشوائي", "shuffle"],
  description: "Shuffle the queue",
  execute: async (message, args, bot) => {
    if (args.length > 0) return;

    const queue = bot.distube.getQueue(message);
    if (!queue) return await message.reply("❌ | There is nothing playing!");

    queue.shuffle();
    await message.reply("🔀 | Shuffled the queue!");
  },
};
