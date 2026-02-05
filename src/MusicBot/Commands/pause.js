export default {
  name: "pause",
  aliases: ["وقف", "stop"],
  description: "Pause the current song",
  execute: async (message, args, bot) => {
    if (args.length > 0) return;

    const queue = bot.distube.getQueue(message);
    if (!queue) return message.reply("❌ | There is nothing in the queue!");
    if (queue.paused) return message.reply("❌ | The music is already paused!");

    queue.pause();
    message.reply("⏸️ | Paused the music.");
  },
};
