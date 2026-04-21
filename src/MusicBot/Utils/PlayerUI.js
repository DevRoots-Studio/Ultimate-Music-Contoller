import {
  ContainerBuilder,
  TextDisplayBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MediaGalleryBuilder,
  MessageFlags,
  AttachmentBuilder,
} from "discord.js";
import logger from "../../shared/utils/logger.js";
import path from "path";
import { emojiComponent, emojiText } from "./emoji.js";

const panelAttachment = new AttachmentBuilder(
  path.resolve("src/Assets/Panel.png"),
  {
    name: "panel.png",
  },
);

export async function updatePlayingMessage(queue) {
  logger.info("Updating playing message...");
  if (!queue || !queue.textChannel) return;
  const song = queue.songs[0];
  if (!song) return;
  const bot = queue._musicBot || null;

  const infoContainer = new ContainerBuilder().addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      `## ${emojiText(bot, "player.now_playing", "🎵")} ${song.name}\n` +
        `${emojiText(bot, "player.user", "👤")} ${song.user}\n` +
        `${emojiText(bot, "player.duration", "⏱️")} ${queue.formattedCurrentTime} / ${song.formattedDuration}\n` +
        `${emojiText(bot, "player.volume_up", "🔊")} ${queue.volume}%\n` +
        `${emojiText(bot, "player.tracks", "📀")} ${queue.songs.length}\n` +
        `${emojiText(bot, "player.loop_queue", "🔁")} ${
          queue.repeatMode === 1
            ? "Track"
            : queue.repeatMode === 2
              ? "Queue"
              : "Off"
        } | ${emojiText(bot, "player.autoplay", "🤖")} ${queue.autoplay ? "On" : "Off"}`,
    ),
  );

  if (panelAttachment) {
    infoContainer.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems({
        media: { url: "attachment://panel.png" },
      }),
    );
  }

  const btn = (id, key, fallback, state = "off") =>
    new ButtonBuilder()
      .setCustomId(id)
      .setEmoji(emojiComponent(bot, key, fallback))
      .setStyle(
        state === "on"
          ? ButtonStyle.Success
          : state === "danger"
            ? ButtonStyle.Danger
            : ButtonStyle.Secondary,
      );

  const row1 = new ActionRowBuilder().addComponents(
    btn("player_prev", "player.prev", "⏮️"),
    btn("player_rewind10", "player.rewind10", "⏪"),
    btn(
      "player_pause",
      queue.paused ? "player.play" : "player.pause",
      queue.paused ? "▶️" : "⏸️",
      queue.paused ? "danger" : "on",
    ),
    btn("player_forward10", "player.forward10", "⏩"),
    btn("player_skip", "player.skip", "⏭️"),
  );

  const row2 = new ActionRowBuilder().addComponents(
    btn(
      "player_loop_queue",
      "player.loop_queue",
      "🔁",
      queue.repeatMode === 2 ? "on" : "off",
    ),
    btn(
      "player_loop_track",
      "player.loop_track",
      "🔂",
      queue.repeatMode === 1 ? "on" : "off",
    ),
    btn("player_shuffle", "player.shuffle", "🔀"),
    btn("player_autoplay", "player.autoplay", "🤖", queue.autoplay ? "on" : "off"),
    btn("player_queue", "player.queue", "📑"),
  );

  const row3 = new ActionRowBuilder().addComponents(
    btn("player_vol_down", "player.volume_down", "🔉"),
    btn("player_vol_up", "player.volume_up", "🔊"),
    btn("player_info", "player.info", "ℹ️"),
    btn("player_stop", "player.stop", "🛑", "danger"),
    btn("player_disconnect", "player.disconnect", "❌", "danger"),
  );

  const controlsContainer = new ContainerBuilder().addActionRowComponents(
    row1,
    row2,
    row3,
  );

  const payload = {
    components: [infoContainer, controlsContainer],
    flags: MessageFlags.IsComponentsV2,
    files: panelAttachment ? [panelAttachment] : [],
    allowedMentions: { parse: [] },
  };

  const existing = queue.playMessageId
    ? await queue.textChannel.messages
        .fetch(queue.playMessageId)
        .catch(() => null)
    : null;

  if (existing) {
    await existing.edit(payload);
  } else {
    const sent = await queue.textChannel.send(payload);
    queue.playMessageId = sent.id;
  }
}

export default updatePlayingMessage;
