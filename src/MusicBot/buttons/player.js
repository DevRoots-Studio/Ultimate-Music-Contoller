export default {
  name: "player",
  execute: async (interaction, bot) => {
    const action = interaction.customId; // player_pause, player_skip, etc.
    const queue = bot.distube.getQueue(interaction.guildId);

    if (!queue) {
      return interaction.reply({
        content: "❌ | The music has ended!",
        ephemeral: true,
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
        ephemeral: true,
      });
    }

    await interaction.deferUpdate();

    try {
      switch (action) {
        case "player_pause":
          if (queue.paused) {
            queue.resume();
            // You could update the embed here to change button style if you want, but deferUpdate keeps it simple
            interaction.followUp({ content: "▶️ | Resumed!", ephemeral: true });
          } else {
            queue.pause();
            interaction.followUp({ content: "⏸️ | Paused!", ephemeral: true });
          }
          break;

        case "player_skip":
          if (queue.songs.length === 1 && !queue.autoplay) {
            queue.stop();
            interaction.followUp({
              content: "🛑 | Stopped (End of queue)!",
              ephemeral: true,
            });
          } else {
            await queue.skip();
            interaction.followUp({ content: "⏭️ | Skipped!", ephemeral: true });
          }
          break;

        case "player_stop":
          queue.stop();
          interaction.message.delete().catch(() => {}); // Delete the player message
          interaction.followUp({ content: "🛑 | Stopped!", ephemeral: true });
          break;

        case "player_loop":
          // Toggle Loop
          const mode = queue.setRepeatMode(
            queue.repeatMode + 1 > 2 ? 0 : queue.repeatMode + 1
          );
          const modeStr = mode === 2 ? "Queue" : mode === 1 ? "Song" : "Off";
          interaction.followUp({
            content: `🔁 | Loop: **${modeStr}**`,
            ephemeral: true,
          });
          break;
      }
    } catch (error) {
      console.error(error);
      // interaction.followUp({ content: '❌ | Error executing command', ephemeral: true });
    }
  },
};
