export default {
  name: "autoplay",
  aliases: ["ap", "auto", "تلقائي"],
  description: "Toggle autoplay mode",
  scope: "voice",
  execute: async (message, args, bot) => {
    if (args.length > 0) return;

    const queue = bot.distube.getQueue(message);
    if (!queue) return message.reply("❌ | There is nothing playing!");

    const autoplay = queue.toggleAutoplay();
    message.reply(`♾️ | Autoplay: \`${autoplay ? "On" : "Off"}\``);
  },
};
