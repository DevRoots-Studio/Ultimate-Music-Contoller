import updatePlayingMessage from "../../../Utils/PlayerUI.js";
import logger from "../../../../shared/utils/logger.js";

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

      // === STREAM HEALTH MONITORING ===
      // For YouTube songs, set up periodic stream URL refresh to prevent expiry
      if (song.source === "youtube") {
        try {
          // Skip monitoring if already set up for this song/queue combination
          const monitoringKey = `monitor_${song.id}_${queue.id}`;
          if (global._streamMonitors && global._streamMonitors[monitoringKey]) {
            logger.debug(
              `[Stream Monitor] Monitor already active for "${song.name}". Skipping duplicate setup.`,
              "stream-monitor",
            );
            return; // Exit early to avoid duplicate monitors
          }

          if (!global._streamMonitors) {
            global._streamMonitors = {};
          }

          // YouTube URLs typically expire after 5-15 minutes
          // Refresh every 3 minutes to ensure they stay valid
          const REFRESH_INTERVAL = 3 * 60 * 1000; // 3 minutes

          const setupRefreshMonitor = () => {
            const timer = setTimeout(async () => {
              try {
                // Verify song is still playing
                const currentSong = queue?.songs?.[0];
                if (!currentSong || currentSong.id !== song.id) {
                  logger.debug(
                    `[Stream Monitor] Song no longer playing. Cancelling monitor for "${song.name}".`,
                    "stream-monitor",
                  );
                  delete global._streamMonitors[monitoringKey];
                  return;
                }

                logger.debug(
                  `[Stream Monitor] Proactively refreshing stream URL for "${song.name}"...`,
                  "stream-monitor",
                );

                const youtubePlugin = bot.distube.plugins.find(
                  (p) => p.yt || p.refreshStreamURL,
                );
                if (
                  youtubePlugin &&
                  typeof youtubePlugin.refreshStreamURL === "function"
                ) {
                  const newUrl = await youtubePlugin.refreshStreamURL(song);
                  if (newUrl) {
                    logger.success(
                      `[Stream Monitor] Refreshed stream URL for "${song.name}" (prevents mid-stream expiry)`,
                      "stream-monitor",
                    );
                  }
                }

                // Set up next refresh
                setupRefreshMonitor();
              } catch (error) {
                logger.debug(
                  `[Stream Monitor] Error during refresh: ${error.message}`,
                  "stream-monitor",
                );
                // Try again next interval
                setupRefreshMonitor();
              }
            }, REFRESH_INTERVAL);

            global._streamMonitors[monitoringKey] = timer;
          };

          setupRefreshMonitor();
          logger.debug(
            `[Stream Monitor] Started monitoring "${song.name}" (3-min refresh interval)`,
            "stream-monitor",
          );
        } catch (monitorError) {
          logger.debug(
            `[Stream Monitor] Failed to set up monitoring: ${monitorError.message}`,
            "stream-monitor",
          );
        }
      }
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
