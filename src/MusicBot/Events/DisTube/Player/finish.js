export default {
  name: "finish",
  type: "distube",
  execute: (queue, bot) => {
    bot._updateChannelStatus(null, queue.textChannel);
    bot._updatePresence();
  },
};
