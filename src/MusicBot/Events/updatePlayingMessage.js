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
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import fs from "fs";
import logger from "../../shared/utils/logger.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const possiblePaths = [
  resolve(__dirname, "../../assets/panel.png"),
  resolve(__dirname, "../../../old version/src/assets/panel.png"),
];

let panelImageUrl = null;
let panelAttachment = null;
for (const p of possiblePaths) {
  if (fs.existsSync(p)) {
    panelAttachment = new AttachmentBuilder(p, { name: "panel.png" });
    break;
  }
}

export async function updatePlayingMessage(queue) {
  logger.info("Updating playing message...");
  if (!queue || !queue.textChannel) return;
  const song = queue.songs[0];
  if (!song) return;

  const infoContainer = new ContainerBuilder().addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      `## 🎵 ${song.name}\n` +
        `👤 ${song.user}\n` +
        `⏱️ ${queue.formattedCurrentTime} / ${song.formattedDuration}\n` +
        `🔊 ${queue.volume}%\n` +
        `📀 ${queue.songs.length}\n` +
        `🔁 ${
          queue.repeatMode === 1
            ? "Track"
            : queue.repeatMode === 2
              ? "Queue"
              : "Off"
        } | 🤖 ${queue.autoplay ? "On" : "Off"}`,
    ),
  );

  if (panelAttachment) {
    infoContainer.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems({
        media: { url: "attachment://panel.png" },
      }),
    );
  }

  const btn = (id, emoji, state = "off") =>
    new ButtonBuilder()
      .setCustomId(id)
      .setEmoji(emoji)
      .setStyle(
        state === "on"
          ? ButtonStyle.Success
          : state === "danger"
            ? ButtonStyle.Danger
            : ButtonStyle.Secondary,
      );

  const row1 = new ActionRowBuilder().addComponents(
    btn("player_prev", "⏮️"),
    btn("player_rewind10", "⏪"),
    btn(
      "player_pause",
      queue.paused ? "▶️" : "⏸️",
      queue.paused ? "danger" : "on",
    ),
    btn("player_forward10", "⏩"),
    btn("player_skip", "⏭️"),
  );

  const row2 = new ActionRowBuilder().addComponents(
    btn("player_loop_queue", "🔁", queue.repeatMode === 2 ? "on" : "off"),
    btn("player_loop_track", "🔂", queue.repeatMode === 1 ? "on" : "off"),
    btn("player_shuffle", "🔀"),
    btn("player_autoplay", "🤖", queue.autoplay ? "on" : "off"),
    btn("player_queue", "📑"),
  );

  const row3 = new ActionRowBuilder().addComponents(
    btn("player_vol_down", "🔉"),
    btn("player_vol_up", "🔊"),
    btn("player_info", "ℹ️"),
    btn("player_stop", "🛑", "danger"),
    btn("player_disconnect", "❌", "danger"),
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
