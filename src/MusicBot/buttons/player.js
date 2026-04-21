import {
  MessageFlags,
  ContainerBuilder,
  SectionBuilder,
  TextDisplayBuilder,
  ThumbnailBuilder,
  SeparatorBuilder,
  Colors,
} from "discord.js";
import { emojiLine, emojiText } from "../Utils/emoji.js";

export default {
  name: "player",
  execute: async (interaction, bot) => {
    const action = interaction.customId;
    const queue = bot.distube.getQueue(interaction.guildId);
    if (queue) {
      queue._musicBot = bot;
    }

    if (!queue) {
      return interaction.reply({
        content: emojiLine(bot, "common.error", "❌", "The music has ended!"),
        flags: MessageFlags.Ephemeral,
      });
    }

    if (
      !interaction.member.voice.channel ||
      interaction.member.voice.channel.id !==
        interaction.guild.members.me.voice.channelId
    ) {
      return interaction.reply({
        content: emojiLine(
          bot,
          "common.error",
          "❌",
          "You must be in the same voice channel!",
        ),
        flags: MessageFlags.Ephemeral,
      });
    }

    await interaction.deferUpdate();

    try {
      switch (action) {
        case "player_pause":
          if (queue.paused) {
            queue.resume();
            interaction.followUp({
              content: emojiLine(bot, "player.play", "▶️", "Resumed!"),
              flags: MessageFlags.Ephemeral,
            });
          } else {
            queue.pause();
            interaction.followUp({
              content: emojiLine(bot, "player.pause", "⏸️", "Paused!"),
              flags: MessageFlags.Ephemeral,
            });
          }
          break;

        case "player_skip":
          try {
            if (queue.songs.length <= 1 && !queue.autoplay) {
              queue.stop();
              interaction.followUp({
                content: emojiLine(
                  bot,
                  "player.stop",
                  "🛑",
                  "Stopped (End of queue)!",
                ),
                flags: MessageFlags.Ephemeral,
              });
            } else {
              await queue.skip();
              interaction.followUp({
                content: emojiLine(bot, "player.skip", "⏭️", "Skipped!"),
                flags: MessageFlags.Ephemeral,
              });
            }
          } catch (e) {
            interaction.followUp({
              content: emojiLine(
                bot,
                "common.error",
                "❌",
                `Cannot skip: ${e.message}`,
              ),
              flags: MessageFlags.Ephemeral,
            });
          }
          break;

        case "player_prev":
          try {
            await queue.previous();
            interaction.followUp({
              content: emojiLine(
                bot,
                "player.prev",
                "⏮️",
                "Playing previous song!",
              ),
              flags: MessageFlags.Ephemeral,
            });
          } catch (e) {
            interaction.followUp({
              content: emojiLine(
                bot,
                "common.error",
                "❌",
                "No previous song in the history!",
              ),
              flags: MessageFlags.Ephemeral,
            });
          }
          break;

        case "player_stop":
          queue.stop();
          interaction.message
            .delete()
            .catch((err) =>
              console.warn(
                `[player_stop] Failed to delete message: ${err.message}`,
              ),
            );
          interaction.followUp({
            content: emojiLine(bot, "player.stop", "🛑", "Stopped!"),
            flags: MessageFlags.Ephemeral,
          });
          return;

        case "player_disconnect":
          queue.voice.leave();
          interaction.message
            .delete()
            .catch((err) =>
              console.warn(
                `[player_disconnect] Failed to delete message: ${err.message}`,
              ),
            );
          interaction.followUp({
            content: emojiLine(
              bot,
              "player.disconnect",
              "❌",
              "Disconnected!",
            ),
            flags: MessageFlags.Ephemeral,
          });
          return;

        case "player_loop_queue":
          {
            const currentMode = queue.repeatMode;
            const newMode = currentMode === 2 ? 0 : 2;
            queue.setRepeatMode(newMode);
            interaction.followUp({
              content: emojiLine(
                bot,
                "player.loop_queue",
                "🔁",
                `Queue Loop: **${newMode === 2 ? "Enabled" : "Disabled"}**`,
              ),
              flags: MessageFlags.Ephemeral,
            });
          }
          break;

        case "player_loop_track":
          {
            const currentMode = queue.repeatMode;
            const newMode = currentMode === 1 ? 0 : 1;
            queue.setRepeatMode(newMode);
            interaction.followUp({
              content: emojiLine(
                bot,
                "player.loop_track",
                "🔂",
                `Track Loop: **${newMode === 1 ? "Enabled" : "Disabled"}**`,
              ),
              flags: MessageFlags.Ephemeral,
            });
          }
          break;

        case "player_shuffle":
          await queue.shuffle();
          interaction.followUp({
            content: emojiLine(
              bot,
              "player.shuffle",
              "🔀",
              "Shuffled the queue!",
            ),
            flags: MessageFlags.Ephemeral,
          });
          break;

        case "player_autoplay":
          try {
            const autoplay = queue.toggleAutoplay();
            interaction.followUp({
              content: emojiLine(
                bot,
                "player.autoplay",
                "🤖",
                `Autoplay: **${autoplay ? "On" : "Off"}**`,
              ),
              flags: MessageFlags.Ephemeral,
            });
          } catch (err) {
            interaction.followUp({
              content: emojiLine(
                bot,
                "common.error",
                "❌",
                "Error toggling autoplay",
              ),
              flags: MessageFlags.Ephemeral,
            });
          }
          break;

        case "player_vol_down":
          {
            const newVol = Math.max(0, queue.volume - 10);
            queue.setVolume(newVol);
            interaction.followUp({
              content: emojiLine(
                bot,
                "player.volume_down",
                "🔉",
                `Volume: \`${newVol}%\``,
              ),
              flags: MessageFlags.Ephemeral,
            });
          }
          break;

        case "player_vol_up":
          {
            const newVol = Math.min(100, queue.volume + 10);
            queue.setVolume(newVol);
            interaction.followUp({
              content: emojiLine(
                bot,
                "player.volume_up",
                "🔊",
                `Volume: \`${newVol}%\``,
              ),
              flags: MessageFlags.Ephemeral,
            });
          }
          break;

        case "player_queue": {
          const song = queue.songs[0];
          const nextSongs = queue.songs
            .slice(1, 11)
            .map(
              (s, i) =>
                `**${i + 1}.** [${s.name.substring(0, 45)}](${s.url}) - \`${s.formattedDuration}\``,
            )
            .join("\n");

          const container = new ContainerBuilder()
            .setAccentColor(Colors.Blurple)
            .addTextDisplayComponents(
              new TextDisplayBuilder().setContent(
                `## ${emojiText(bot, "player.queue", "📑")} Current Queue`,
              ),
            )
            .addSeparatorComponents(new SeparatorBuilder())
            .addSectionComponents(
              new SectionBuilder()
                .addTextDisplayComponents(
                  new TextDisplayBuilder().setContent(
                    `**Now Playing:**\n[${song.name}](${song.url})\n` +
                      `${emojiText(bot, "player.user", "👤")} **User:** ${song.user}\n` +
                      `${emojiText(bot, "player.duration", "⏱️")} **Duration:** \`${song.formattedDuration}\``,
                  ),
                )
                .setThumbnailAccessory(
                  new ThumbnailBuilder().setURL(song.thumbnail),
                ),
            );

          if (nextSongs) {
            container
              .addSeparatorComponents(new SeparatorBuilder())
              .addTextDisplayComponents(
                new TextDisplayBuilder().setContent(
                  `### Up Next (Next 10)\n${nextSongs}`,
                ),
              );
          }

          container
            .addSeparatorComponents(new SeparatorBuilder())
            .addTextDisplayComponents(
              new TextDisplayBuilder().setContent(
                `${emojiText(bot, "player.tracks", "📀")} **Total Tracks:** ${queue.songs.length} | ${emojiText(bot, "player.duration", "⏱️")} **Total Duration:** ${queue.formattedDuration || "-"}`,
              ),
            );

          interaction.followUp({
            components: [container],
            flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
          });
          return;
        }

        case "player_info": {
          const song = queue.songs[0];
          const container = new ContainerBuilder()
            .setAccentColor(Colors.Blue)
            .addTextDisplayComponents(
              new TextDisplayBuilder().setContent(
                `## ${emojiText(bot, "player.info", "ℹ️")} Player Information`,
              ),
            )
            .addSeparatorComponents(new SeparatorBuilder())
            .addSectionComponents(
              new SectionBuilder()
                .addTextDisplayComponents(
                  new TextDisplayBuilder().setContent(
                    `### ${emojiText(bot, "player.now_playing", "🎵")} Now Playing\n[${song.name}](${song.url})\n\n` +
                      `${emojiText(bot, "player.volume_up", "🔊")} **Volume:** \`${queue.volume}%\`\n` +
                      `${emojiText(bot, "player.loop_queue", "🔁")} **Repeat Mode:** \`${queue.repeatMode === 1 ? "Track" : queue.repeatMode === 2 ? "Queue" : "Off"}\`\n` +
                      `${emojiText(bot, "player.autoplay", "🤖")} **Autoplay:** \`${queue.autoplay ? "On" : "Off"}\`\n` +
                      `🎙️ **Voice Channel:** <#${interaction.member.voice.channelId}>`,
                  ),
                )
                .setThumbnailAccessory(
                  new ThumbnailBuilder().setURL(song.thumbnail),
                ),
            );

          interaction.followUp({
            components: [container],
            flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
          });
          return;
        }

        case "player_rewind10":
          try {
            const currentTime = queue.currentTime || 0;
            const newTime = Math.max(0, currentTime - 10);
            await queue.seek(newTime);
            interaction.followUp({
              content: emojiLine(
                bot,
                "player.rewind10",
                "⏪",
                `Rewound 10s to: \`${newTime}s\``,
              ),
              flags: MessageFlags.Ephemeral,
            });
          } catch (e) {
            interaction.followUp({
              content: emojiLine(
                bot,
                "common.error",
                "❌",
                `Failed to rewind: ${e.message}`,
              ),
              flags: MessageFlags.Ephemeral,
            });
          }
          break;

        case "player_forward10":
          try {
            const currentTime = queue.currentTime || 0;
            const duration = queue.songs[0]?.duration || 0;
            const newTime = Math.min(duration, currentTime + 10);
            await queue.seek(newTime);
            interaction.followUp({
              content: emojiLine(
                bot,
                "player.forward10",
                "⏩",
                `Forwarded 10s to: \`${newTime}s\``,
              ),
              flags: MessageFlags.Ephemeral,
            });
          } catch (e) {
            interaction.followUp({
              content: emojiLine(
                bot,
                "common.error",
                "❌",
                `Failed to forward: ${e.message}`,
              ),
              flags: MessageFlags.Ephemeral,
            });
          }
          break;

        default:
          interaction.followUp({
            content: emojiLine(bot, "common.error", "❌", "Unknown action"),
            flags: MessageFlags.Ephemeral,
          });
          return;
      }

      try {
        const { updatePlayingMessage } = await import("../Utils/PlayerUI.js");
        await updatePlayingMessage(queue);
      } catch (err) {
        console.error("Error updating Player UI:", err);
      }
    } catch (error) {
      console.error(error);
    }
  },
};
