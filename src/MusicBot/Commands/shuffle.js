export default {
  name: "shuffle",
  aliases: ["mix", "عشوائي"],
  description: "Shuffle the queue",
  execute: async (message, args, bot) => {
    const queue = bot.distube.getQueue(message);
    if (!queue) return message.reply("❌ | There is nothing playing!");

    queue.shuffle();
    message.reply("🔀 | Shuffled the queue!");
  },
};
