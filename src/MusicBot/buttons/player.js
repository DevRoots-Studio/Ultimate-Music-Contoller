import {
  MessageFlags,
  ContainerBuilder,
  SectionBuilder,
  TextDisplayBuilder,
  ThumbnailBuilder,
  SeparatorBuilder,
  Colors,
} from "discord.js";

export default {
  name: "player",
  execute: async (interaction, bot) => {
    const action = interaction.customId;
    const queue = bot.distube.getQueue(interaction.guildId);

    if (!queue) {
      return interaction.reply({
        content: "❌ | The music has ended!",
        flags: MessageFlags.Ephemeral,
      });
    }

    if (
      !interaction.member.voice.channel ||
      interaction.member.voice.channel.id !==
        interaction.guild.members.me.voice.channelId
    ) {
      return interaction.reply({
        content: "❌ | You must be in the same voice channel!",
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
              content: "▶️ | Resumed!",
              flags: MessageFlags.Ephemeral,
            });
          } else {
            queue.pause();
            interaction.followUp({
              content: "⏸️ | Paused!",
              flags: MessageFlags.Ephemeral,
            });
          }
          break;

        case "player_skip":
          try {
            if (queue.songs.length <= 1 && !queue.autoplay) {
              queue.stop();
              interaction.followUp({
                content: "🛑 | Stopped (End of queue)!",
                flags: MessageFlags.Ephemeral,
              });
            } else {
              await queue.skip();
              interaction.followUp({
                content: "⏭️ | Skipped!",
                flags: MessageFlags.Ephemeral,
              });
            }
          } catch (e) {
            interaction.followUp({
              content: `❌ | Cannot skip: ${e.message}`,
              flags: MessageFlags.Ephemeral,
            });
          }
          break;

        case "player_prev":
          try {
            await queue.previous();
            interaction.followUp({
              content: "⏮️ | Playing previous song!",
              flags: MessageFlags.Ephemeral,
            });
          } catch (e) {
            interaction.followUp({
              content: "❌ | No previous song in the history!",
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
            content: "🛑 | Stopped!",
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
            content: "❌ | Disconnected!",
            flags: MessageFlags.Ephemeral,
          });
          return;

        case "player_loop_queue":
          {
            const currentMode = queue.repeatMode;
            const newMode = currentMode === 2 ? 0 : 2;
            queue.setRepeatMode(newMode);
            interaction.followUp({
              content: `🔁 | Queue Loop: **${newMode === 2 ? "Enabled" : "Disabled"}**`,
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
              content: `🔂 | Track Loop: **${newMode === 1 ? "Enabled" : "Disabled"}**`,
              flags: MessageFlags.Ephemeral,
            });
          }
          break;

        case "player_shuffle":
          await queue.shuffle();
          interaction.followUp({
            content: "🔀 | Shuffled the queue!",
            flags: MessageFlags.Ephemeral,
          });
          break;

        case "player_autoplay":
          try {
            const autoplay = queue.toggleAutoplay();
            interaction.followUp({
              content: `🤖 | Autoplay: **${autoplay ? "On" : "Off"}**`,
              flags: MessageFlags.Ephemeral,
            });
          } catch (err) {
            interaction.followUp({
              content: `❌ | Error toggling autoplay`,
              flags: MessageFlags.Ephemeral,
            });
          }
          break;

        case "player_vol_down":
          {
            const newVol = Math.max(0, queue.volume - 10);
            queue.setVolume(newVol);
            interaction.followUp({
              content: `🔉 | Volume: \`${newVol}%\``,
              flags: MessageFlags.Ephemeral,
            });
          }
          break;

        case "player_vol_up":
          {
            const newVol = Math.min(100, queue.volume + 10);
            queue.setVolume(newVol);
            interaction.followUp({
              content: `🔊 | Volume: \`${newVol}%\``,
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
              new TextDisplayBuilder().setContent(`## 📑 Current Queue`),
            )
            .addSeparatorComponents(new SeparatorBuilder())
            .addSectionComponents(
              new SectionBuilder()
                .addTextDisplayComponents(
                  new TextDisplayBuilder().setContent(
                    `**Now Playing:**\n[${song.name}](${song.url})\n` +
                      `👤 **User:** ${song.user}\n` +
                      `⏱️ **Duration:** \`${song.formattedDuration}\``,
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
                `📀 **Total Tracks:** ${queue.songs.length} | ⏱️ **Total Duration:** ${queue.formattedDuration || "-"}`,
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
              new TextDisplayBuilder().setContent(`## ℹ️ Player Information`),
            )
            .addSeparatorComponents(new SeparatorBuilder())
            .addSectionComponents(
              new SectionBuilder()
                .addTextDisplayComponents(
                  new TextDisplayBuilder().setContent(
                    `### 🎵 Now Playing\n[${song.name}](${song.url})\n\n` +
                      `🔊 **Volume:** \`${queue.volume}%\`\n` +
                      `🔁 **Repeat Mode:** \`${queue.repeatMode === 1 ? "Track" : queue.repeatMode === 2 ? "Queue" : "Off"}\`\n` +
                      `🤖 **Autoplay:** \`${queue.autoplay ? "On" : "Off"}\`\n` +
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
              content: `⏪ | Rewound 10s to: \`${newTime}s\``,
              flags: MessageFlags.Ephemeral,
            });
          } catch (e) {
            interaction.followUp({
              content: `❌ | Failed to rewind: ${e.message}`,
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
              content: `⏩ | Forwarded 10s to: \`${newTime}s\``,
              flags: MessageFlags.Ephemeral,
            });
          } catch (e) {
            interaction.followUp({
              content: `❌ | Failed to forward: ${e.message}`,
              flags: MessageFlags.Ephemeral,
            });
          }
          break;

        default:
          interaction.followUp({
            content: "❌ | Unknown action",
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
