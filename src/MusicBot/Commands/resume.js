export default {
  name: "resume",
  aliases: ["unpause", "استئناف", "استمر"],
  description: "Resume the paused song",
  execute: async (message, args, bot) => {
    if (args.length > 0) return;

    const queue = bot.distube.getQueue(message);
    if (!queue) return message.reply("❌ | There is nothing in the queue!");
    if (!queue.paused) return message.reply("❌ | The music is not paused!");

    queue.resume();
    message.reply("▶️ | Resumed the music.");
  },
};
