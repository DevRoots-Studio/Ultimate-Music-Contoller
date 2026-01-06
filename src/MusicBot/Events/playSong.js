import updatePlayingMessage from "./updatePlayingMessage.js";

export default {
  name: "playSong",
  type: "distube",
  execute: async (queue, song) => {
    try {
      await updatePlayingMessage(queue);
    } catch (e) {
      console.error("playSong handler error:", e);
      // Fallback to a simple message so the user still gets feedback
      queue.textChannel &&
        queue.textChannel
          .send({
            content: `🎶 | Playing **[${song.name}](${song.url})** - \`${song.formattedDuration}\`\nRequested by: ${song.user}`,
          })
          .catch(() => {});
    }
  },
};
