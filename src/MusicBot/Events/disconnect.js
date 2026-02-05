export default {
  name: "disconnect",
  type: "distube",
  execute: (queue, bot) => {
    bot._updateChannelStatus(null, queue.textChannel);
    bot._updatePresence();
  },
};
