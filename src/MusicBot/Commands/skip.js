export default {
  name: "skip",
  aliases: ["s", "next", "تخطي"],
  description: "Skip the current song",
  scope: "voice",
  execute: async (message, args, bot) => {
    if (args.length > 0) return;

    const queue = bot.distube.getQueue(message);
    if (!queue) return message.reply("❌ | There is nothing in the queue!");

    try {
      if (queue.songs.length === 1 && !queue.autoplay) {
        queue.stop();
        return message.reply("🛑 | No more songs in queue, stopping.");
      }

      const song = await queue.skip();
      message.reply(`⏭️ | Skipped! Now playing:\n${song.name}`);
    } catch (e) {
      message.reply(`❌ | ${e.message}`);
    }
  },
};
