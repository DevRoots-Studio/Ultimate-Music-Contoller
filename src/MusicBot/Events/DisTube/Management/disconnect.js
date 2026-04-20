export default {
  name: "disconnect",
  type: "distube",
  execute: (queue, bot) => {
    bot._updateChannelStatus(null, queue.textChannel);
    bot._updatePresence();

    // Clean up stream monitoring timers when bot disconnects
    if (global._streamMonitors) {
      const keysToDelete = Object.keys(global._streamMonitors).filter(
        (key) => key.includes(`_${queue.id}`) || key.includes(queue.id),
      );
      keysToDelete.forEach((key) => {
        clearTimeout(global._streamMonitors[key]);
        delete global._streamMonitors[key];
      });
    }
  },
};
