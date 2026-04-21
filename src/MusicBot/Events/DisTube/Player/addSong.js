import { emojiLine } from "../../../Utils/emoji.js";

export default {
  name: "addSong",
  type: "distube",
  execute: (queue, song, bot) => {
    queue._musicBot = bot;
    queue.textChannel.send({
      content: emojiLine(
        bot,
        "common.success",
        "✅",
        `Added **[${song.name}](${song.url})** - \`${song.formattedDuration}\` to the queue.`,
      ),
    });
  },
};
