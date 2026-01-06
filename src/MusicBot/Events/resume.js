import updatePlayingMessage from "./updatePlayingMessage.js";

export default {
  name: "resume",
  type: "distube",
  execute: async (queue) => {
    try {
      await updatePlayingMessage(queue);
    } catch (e) {
      console.error("resume handler error:", e?.message || e);
    }
  },
};
