import updatePlayingMessage from "../../../Utils/PlayerUI.js";

export default {
  name: "resume",
  type: "distube",
  execute: async (queue, bot) => {
    try {
      const song = queue.songs[0];
      if (song) bot._updateChannelStatus(song.name, queue.textChannel);
      await updatePlayingMessage(queue);
    } catch (e) {
      console.error("resume handler error:", e?.message || e);
    }
  },
};
