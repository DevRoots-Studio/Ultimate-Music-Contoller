import { MessageFlags } from "discord.js";

export default {
  name: "player",
  execute: async (interaction, bot) => {
    const action = interaction.customId; // player_pause, player_skip, etc.
    const queue = bot.distube.getQueue(interaction.guildId);

    if (!queue) {
      return interaction.reply({
        content: "❌ | The music has ended!",
        flags: MessageFlags.Ephemeral,
      });
    }

    // Check voice channel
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
          // update the player message so button style/emoji can reflect state
          try {
            const { default: updatePlayingMessage } =
              await import("../Events/updatePlayingMessage.js");
            await updatePlayingMessage(queue);
          } catch (err) {}
          break;

        case "player_skip":
          if (queue.songs.length === 1 && !queue.autoplay) {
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
          break;

        case "player_stop":
          queue.stop();
          interaction.message.delete().catch(() => {}); // Delete the player message
          interaction.followUp({
            content: "🛑 | Stopped!",
            flags: MessageFlags.Ephemeral,
          });
          break;

        case "player_loop":
        case "player_repeat":
          // Toggle Loop (repeat)
          try {
            // Prefer distube helper if available
            if (
              bot.distube &&
              typeof bot.distube.setRepeatMode === "function"
            ) {
              bot.distube.setRepeatMode(interaction);
            } else {
              queue.setRepeatMode(
                queue.repeatMode + 1 > 2 ? 0 : queue.repeatMode + 1,
              );
            }
            const mode = queue.repeatMode;
            const modeStr = mode === 2 ? "Queue" : mode === 1 ? "Song" : "Off";
            interaction.followUp({
              content: `🔁 | Loop: **${modeStr}**`,
              flags: MessageFlags.Ephemeral,
            });
            const { default: updatePlayingMessage } =
              await import("../Events/updatePlayingMessage.js");
            await updatePlayingMessage(queue);
          } catch (err) {
            interaction.followUp({
              content: `❌ | Error toggling loop`,
              flags: MessageFlags.Ephemeral,
            });
          }
          break;

        case "player_shuffle":
          queue.shuffle();
          interaction.followUp({
            content: "🔀 | Shuffled the queue!",
            flags: MessageFlags.Ephemeral,
          });
          break;

        case "player_autoplay":
          try {
            await queue.toggleAutoplay?.();
            interaction.followUp({
              content: `🔂 | Autoplay: **${queue.autoplay ? "On" : "Off"}**`,
              flags: MessageFlags.Ephemeral,
            });
            const { default: updatePlayingMessage } =
              await import("../Events/updatePlayingMessage.js");
            await updatePlayingMessage(queue);
          } catch (err) {
            interaction.followUp({
              content: `❌ | Error toggling autoplay`,
              flags: MessageFlags.Ephemeral,
            });
          }
          break;

        case "player_volumeDown":
          {
            const newVol = Math.max(0, queue.volume - 10);
            queue.setVolume(newVol);
            interaction.followUp({
              content: `🔉 | Volume: \`${newVol}%\``,
              flags: MessageFlags.Ephemeral,
            });
            const { default: updatePlayingMessage } =
              await import("../Events/updatePlayingMessage.js");
            await updatePlayingMessage(queue);
          }
          break;

        case "player_volumeUp":
          {
            const newVol = Math.min(100, queue.volume + 10);
            queue.setVolume(newVol);
            interaction.followUp({
              content: `🔊 | Volume: \`${newVol}%\``,
              flags: MessageFlags.Ephemeral,
            });
            const { default: updatePlayingMessage } =
              await import("../Events/updatePlayingMessage.js");
            await updatePlayingMessage(queue);
          }
          break;

        case "player_queueInfo":
          {
            const currentSong = queue.songs[0];
            const queueEmbed = {
              title: `📑 Current Queue`,
              description: `**Now:** [${currentSong.name}](${currentSong.url}) - \`${currentSong.formattedDuration}\` - Requested by ${currentSong.user}`,
              thumbnail: { url: currentSong.thumbnail },
              fields: [
                {
                  name: "Total Tracks",
                  value: `${queue.songs.length}`,
                  inline: true,
                },
                {
                  name: "Total Duration",
                  value: `${queue.formattedDuration || "-"}`,
                  inline: true,
                },
              ],
            };
            const nextSongs = queue.songs
              .slice(1, 6)
              .map(
                (s, i) =>
                  `**${i + 1}.** [${s.name}](${s.url}) - \`${s.formattedDuration}\``,
              )
              .join("\n");
            if (nextSongs)
              queueEmbed.fields.push({
                name: "Up Next (first 5)",
                value: nextSongs,
              });
            interaction.followUp({
              embeds: [queueEmbed],
              flags: MessageFlags.Ephemeral,
            });
          }
          break;

        case "player_info":
          interaction.followUp({
            content: "🔎 | Bot info",
            flags: MessageFlags.Ephemeral,
          });
          break;

        case "player_rewind10":
          try {
            const currentTime = queue.currentTime || 0;
            const newTime = Math.max(0, currentTime - 10);
            await queue.seek(newTime);
            const fmt =
              bot.distube?.util?.formatTime ||
              bot.distube?.utils?.formatTime ||
              ((n) => n);
            interaction.followUp({
              content: `⏪ | Rewinded 10s to: \`${fmt(newTime)}\``,
              flags: MessageFlags.Ephemeral,
            });
          } catch (e) {
            interaction.followUp({
              content: `❌ | Failed to rewind: ${e?.message || e}`,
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
            const fmtF =
              bot.distube?.util?.formatTime ||
              bot.distube?.utils?.formatTime ||
              ((n) => n);
            interaction.followUp({
              content: `⏩ | Forwarded 10s to: \`${fmtF(newTime)}\``,
              flags: MessageFlags.Ephemeral,
            });
          } catch (e) {
            interaction.followUp({
              content: `❌ | Failed to forward: ${e?.message || e}`,
              flags: MessageFlags.Ephemeral,
            });
          }
          break;

        default:
          interaction.followUp({
            content: "❌ | Unknown action",
            flags: MessageFlags.Ephemeral,
          });
      }
    } catch (error) {
      console.error(error);
    }
  },
};
