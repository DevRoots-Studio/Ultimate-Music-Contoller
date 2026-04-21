import logger from "../../../../shared/utils/logger.js";

const MAX_STREAM_RECOVERY_ATTEMPTS = 2;

function resolveErrorContext(arg1, arg2, arg3) {
  if (arg2 && typeof arg2 === "object" && Array.isArray(arg2.songs)) {
    return {
      error: arg1,
      queue: arg2,
      failedSong: arg3 || null,
      channel: arg2.textChannel || null,
    };
  }

  if (arg1 && typeof arg1 === "object" && Array.isArray(arg1.songs)) {
    return {
      error: arg2,
      queue: arg1,
      failedSong: arg3 || null,
      channel: arg1.textChannel || null,
    };
  }

  return {
    error: arg1,
    queue: null,
    failedSong: null,
    channel: arg1 && typeof arg1.send === "function" ? arg1 : null,
  };
}

function isRecoverableStreamError(errorMsg) {
  return (
    errorMsg &&
    (errorMsg.includes("403") ||
      errorMsg.includes("410") ||
      errorMsg.includes("Forbidden") ||
      errorMsg.includes("Gone") ||
      errorMsg.includes("stream") ||
      errorMsg.includes("HTTP") ||
      errorMsg.includes("connection") ||
      errorMsg.includes("timeout"))
  );
}

function getPlayableSong(song) {
  if (!song) {
    return null;
  }

  if (song.stream?.playFromSource) {
    return song;
  }

  if (song.stream?.song?.stream?.playFromSource) {
    return song.stream.song;
  }

  return song;
}

export default {
  name: "error",
  type: "distube",
  execute: async (arg1, arg2, arg3, bot) => {
    const { error, queue, failedSong, channel } = resolveErrorContext(
      arg1,
      arg2,
      arg3,
    );
    const errorMsg = error?.message || String(error);

    if (isRecoverableStreamError(errorMsg) && queue && failedSong) {
      const playableSong = getPlayableSong(failedSong);
      const isYoutubeSong =
        failedSong.source === "youtube" || playableSong?.source === "youtube";

      if (isYoutubeSong) {
        const attempts = Number(failedSong._streamRecoveryAttempts || 0);
        const resumePosition = Math.max(
          0,
          Number(failedSong._lastKnownPlaybackSeconds || 0),
          Number(queue.currentTime || 0),
        );

        if (attempts < MAX_STREAM_RECOVERY_ATTEMPTS) {
          failedSong._streamRecoveryAttempts = attempts + 1;
          failedSong._preserveStreamRecoveryState = true;
          failedSong._lastKnownPlaybackSeconds = resumePosition;
          queue._beginTime = resumePosition;

          if (playableSong?.stream?.playFromSource) {
            delete playableSong.stream.url;
          }

          if (queue.songs[0] !== failedSong) {
            queue.songs.unshift(failedSong);
          }

          logger.warn(
            `Recoverable stream error for "${failedSong.name}". Preserving queue state and resuming from ${resumePosition}s (attempt ${failedSong._streamRecoveryAttempts}/${MAX_STREAM_RECOVERY_ATTEMPTS}).`,
            "error-handler",
          );

          const youtubePlugin = bot?.distube?.plugins?.find(
            (plugin) => plugin.yt || plugin.refreshStreamURL,
          );
          if (
            youtubePlugin &&
            typeof youtubePlugin.refreshStreamURL === "function"
          ) {
            void youtubePlugin
              .refreshStreamURL(playableSong || failedSong)
              .then((newUrl) => {
                if (!newUrl) {
                  logger.warn(
                    `Deferred stream refresh returned no URL for "${failedSong.name}". DisTube will fetch a fresh stream on replay.`,
                    "error-handler",
                  );
                  return;
                }

                logger.success(
                  `Deferred stream refresh succeeded for "${failedSong.name}" via ${failedSong._lastStreamExtractor || "unknown"} at ${resumePosition}s.`,
                  "error-handler",
                );
              })
              .catch((refreshErr) => {
                logger.warn(
                  `Deferred stream refresh failed for "${failedSong.name}". Replay will rely on a fresh extractor lookup.`,
                  "error-handler",
                  refreshErr,
                );
              });
          }

          return;
        }

        logger.warn(
          `Stream recovery retry cap reached for "${failedSong.name}". Allowing normal error handling to continue.`,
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
