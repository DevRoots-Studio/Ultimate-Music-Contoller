import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
} from "discord.js";

export default {
  name: "nowplaying",
  aliases: ["np", "الان", "حاليا"],
  description: "Show current song",
  execute: async (message, args, bot) => {
    if (args.length > 0) return;

    const queue = bot.distube.getQueue(message);
    if (!queue) return message.reply("❌ | There is nothing playing!");

    const song = queue.songs[0];

    const embed = new EmbedBuilder()
      .setColor("Blue")
      .setTitle("Now Playing")
      .setDescription(`**[${song.name}](${song.url})**`)
      .addFields(
        {
          name: "Duration",
          value: `\`${queue.formattedCurrentTime} / ${song.formattedDuration}\``,
          inline: true,
        },
        { name: "Requested by", value: `${song.user}`, inline: true },
        { name: "Volume", value: `\`${queue.volume}%\``, inline: true },
        {
          name: "Filter",
          value: `\`${queue.filters.names.join(", ") || "Off"}\``,
          inline: true,
        },
        {
          name: "Loop",
          value: `\`${
            queue.repeatMode
              ? queue.repeatMode === 2
                ? "Queue"
                : "Song"
              : "Off"
          }\``,
          inline: true,
        },
        {
          name: "Autoplay",
          value: `\`${queue.autoplay ? "On" : "Off"}\``,
          inline: true,
        },
      )
      .setThumbnail(song.thumbnail)
      .setFooter({ text: `Queue: ${queue.songs.length} songs` });

    // Add Buttons
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("player_pause")
        .setEmoji(queue.paused ? "▶️" : "⏸️")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId("player_skip")
        .setEmoji("⏭️")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId("player_loop")
        .setEmoji("🔁")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId("player_stop")
        .setEmoji("⏹️")
        .setStyle(ButtonStyle.Danger),
    );

    message.reply({ embeds: [embed], components: [row] });
  },
};
