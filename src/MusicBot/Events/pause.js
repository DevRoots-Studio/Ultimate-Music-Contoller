import updatePlayingMessage from "./updatePlayingMessage.js";

export default {
  name: "pause",
  type: "distube",
  execute: async (queue) => {
    try {
      await updatePlayingMessage(queue);
    } catch (e) {
      console.error("pause handler error:", e?.message || e);
    }
  },
};
