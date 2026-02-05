export default {
  name: "ping",
  description: "Check bot latency",
  scope: "global",
  execute: async (message, args, bot) => {
    if (args.length > 0) return;

    const msg = await message.reply("🏓 Pinging...");
    const latency = msg.createdTimestamp - message.createdTimestamp;
    const apiLatency = Math.round(bot.client.ws.ping);

    msg.edit(
      `🏓 Pong!\n**Latency:** \`${latency}ms\`\n**API Latency:** \`${apiLatency}ms\`\n**Bot ID:** \`${bot.config.botId}\``,
    );
  },
};
