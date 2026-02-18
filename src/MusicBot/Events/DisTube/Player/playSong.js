import updatePlayingMessage from "../../../Utils/PlayerUI.js";

export default {
  name: "playSong",
  type: "distube",
  execute: async (queue, song, bot) => {
    try {
      // Update bot presence (returns to profile setting) and channel status (song name)
      bot._updatePresence();
      bot._updateChannelStatus(song.name, queue.textChannel);

      // Delete previous message if it exists to send a fresh one for the next song
      if (queue.playMessageId) {
        try {
          const oldMessage = await queue.textChannel.messages.fetch(
            queue.playMessageId,
          );
          if (oldMessage && oldMessage.deletable) {
            await oldMessage
              .delete()
              .catch((err) =>
                console.warn(
                  `[playSong] Failed to delete old message: ${err.message}`,
                ),
              );
          }
        } catch (err) {
          // Ignore fetch/delete errors (e.g. message already deleted) but log it
          console.debug(`[playSong] Message cleanup info: ${err.message}`);
        }
        queue.playMessageId = null;
      }

      await updatePlayingMessage(queue);
    } catch (e) {
      console.error("playSong handler error:", e);
      queue.textChannel &&
        queue.textChannel
          .send({
            content: `🎶 | Playing **[${song.name}](${song.url})** - \`${song.formattedDuration}\`\nRequested by: ${song.user}`,
          })
          .catch((err) =>
            console.error(
              `[playSong] Critical failure: Could not send fallback message: ${err.message}`,
            ),
          );
    }
  },
};
