import updatePlayingMessage from "../../../Utils/PlayerUI.js";

export default {
  name: "pause",
  type: "distube",
  execute: async (queue, bot) => {
    try {
      const song = queue.songs[0];
      if (song)
        bot._updateChannelStatus(`Paused: ${song.name}`, queue.textChannel);
      await updatePlayingMessage(queue);
    } catch (e) {
      console.error("pause handler error:", e?.message || e);
    }
  },
};
