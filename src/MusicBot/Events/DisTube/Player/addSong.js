export default {
  name: "addSong",
  type: "distube",
  execute: (queue, song) => {
    queue.textChannel.send({
      content: `✅ | Added **[${song.name}](${song.url})** - \`${song.formattedDuration}\` to the queue.`,
    });
  },
};
