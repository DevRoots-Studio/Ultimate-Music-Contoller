import logger from "../../../../shared/utils/logger.js";

export default {
  name: "error",
  type: "distube",
  execute: async (arg1, arg2, bot) => {
    let queue = null;
    let error = arg1;

    // Determine which argument is what
    // DisTube error event can be: (queue, error) or (error)
    if (arg1 && arg1.songs) {
      // arg1 is queue
      queue = arg1;
      error = arg2;
    } else if (arg2 && arg2.songs) {
      // arg2 is queue
      queue = arg2;
      error = arg1;
    }

    const channel =
      queue?.textChannel ||
      (arg1 && typeof arg1.send === "function" ? arg1 : null);
    const errorMsg = error?.message || String(error);

    // Detect stream URL expiration errors (403, 410, etc.)
    const isStreamError =
      errorMsg &&
      (errorMsg.includes("403") ||
        errorMsg.includes("410") ||
        errorMsg.includes("Forbidden") ||
        errorMsg.includes("Gone") ||
        errorMsg.includes("stream") ||
        errorMsg.includes("HTTP") ||
        errorMsg.includes("connection") ||
        errorMsg.includes("timeout"));

    if (isStreamError && queue && queue.songs && queue.songs.length > 0) {
      try {
        const currentSong = queue.songs[0];
        if (currentSong && bot && bot.distube && bot.distube.plugins) {
          logger.warn(
            `Detected stream error for "${currentSong.name}". Attempting stream URL refresh...`,
            "error-handler",
          );

          // Get YouTube plugin
          const youtubePlugin = bot.distube.plugins.find(
            (p) => p.yt || p.refreshStreamURL,
          );
          if (
            youtubePlugin &&
            typeof youtubePlugin.refreshStreamURL === "function"
          ) {
            const newUrl = await youtubePlugin.refreshStreamURL(currentSong);
            if (newUrl) {
              logger.success(
                `Stream URL refreshed successfully for "${currentSong.name}". Attempting to resume playback...`,
                "error-handler",
              );
              // Retry playing the song
              try {
                await queue.skip();
              } catch (retryErr) {
                logger.debug(
                  `Failed to skip to retry: ${retryErr.message}`,
                  "error-handler",
                );
              }
              return; // Exit early, don't show error to user
            } else {
              logger.warn(
                `Failed to refresh stream URL for "${currentSong.name}". URL may still be invalid.`,
                "error-handler",
              );
            }
          }
        }
      } catch (refreshErr) {
        logger.debug(
          `Error during stream URL refresh attempt: ${refreshErr.message}`,
          "error-handler",
        );
      }
    }

    // Send error message to channel
    if (channel) {
      try {
        channel
          .send(`⛔ | An error encountered: ${errorMsg.slice(0, 1974)}`)
          .catch((e) => console.error("Failed to send error message:", e));
      } catch (err) {
        console.error("Failed to process error message:", err);
      }
    }
    console.error("DisTube Error:", error);
  },
};
