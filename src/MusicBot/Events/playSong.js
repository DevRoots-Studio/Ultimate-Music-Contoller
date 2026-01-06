export default {
  name: "playSong",
  type: "distube",
  execute: (queue, song) => {
    queue.textChannel.send({
      content: `🎶 | Playing **[${song.name}](${song.url})** - \`${song.formattedDuration}\`\nRequested by: ${song.user}`,
    });
  },
};
