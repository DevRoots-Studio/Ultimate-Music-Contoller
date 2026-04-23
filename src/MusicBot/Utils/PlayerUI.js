import {
  ContainerBuilder,
  TextDisplayBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  SectionBuilder,
  MediaGalleryBuilder,
  MessageFlags,
  AttachmentBuilder,
  ThumbnailBuilder,
  MediaGalleryItemBuilder,
} from "discord.js";
import { emojiComponent } from "./emoji.js";

import path from "path";

const controlsImage = new AttachmentBuilder(
  path.resolve("src/Assets/Controls.png"),
  { name: "controls.png" },
);

const YT_API_KEY = process.env.YT_API_KEY;

export async function updatePlayingMessage(queue) {
  if (!queue?.textChannel) return;

  const song = queue.songs?.[0];
  if (!song) return;
  const bot = queue._musicBot || null;
  // === YouTube Data (cached) ===
  let videoData = song._ytCache ?? null;

  if (!videoData) {
    const fetched = await getYouTubeData(song.id);
    if (fetched) videoData = song._ytCache = fetched;
  }

  const thumbnailUrl = videoData?.thumbnail || song.thumbnail;
  if (!thumbnailUrl) return;

  const channelId = videoData?.channelId || song.channelId;

  let channelImage = song._ytChannelAvatar;
  if (!channelImage) {
    channelImage = await getChannelAvatar(channelId);
    song._ytChannelAvatar = channelImage;
  }

  // === Media (stacked galleries) ===
  const mediaContainer = new ContainerBuilder().addMediaGalleryComponents(
    new MediaGalleryBuilder().addItems(
      new MediaGalleryItemBuilder().setURL(thumbnailUrl),
    ),
    new MediaGalleryBuilder().addItems(
      new MediaGalleryItemBuilder().setURL("attachment://controls.png"),
    ),
  );

  // === Info Section ===
  const infoContainer = new ContainerBuilder().addSectionComponents(
    new SectionBuilder()
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `## ${videoData?.title || song.name}\n` +
            `👤 ${videoData?.channelTitle || song.user}\n` +
            `👍 ${song.likes ?? 0}`,
        ),
      )
      .setThumbnailAccessory(
        new ThumbnailBuilder().setURL(
          channelImage || "https://i.imgur.com/Default.png",
        ),
      ),
  );

  // === Button Factory ===
  const btn = (id, key, fallback, state = "off", label = undefined) =>
    new ButtonBuilder({ label })
      .setCustomId(id)
      .setEmoji(emojiComponent(bot, key, fallback))
      .setLabel(label)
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
    btn(
      "player_autoplay",
      "player.autoplay",
      "🤖",
      queue.autoplay ? "on" : "off",
    ),
    btn("player_queue", "player.queue", "📑"),
  );
  const row3 = new ActionRowBuilder().addComponents(
    btn("player_vol_down", "player.volume_down", "🔉"),
    btn("player_vol_up", "player.volume_up", "🔊"),
    btn("player_info", "player.info", "ℹ️"),
    btn("player_stop", "player.stop", "🛑", "danger"),
    btn("player_disconnect", "player.disconnect", "❌", "danger"),
  );
  // const controlsContainer = new ContainerBuilder().addActionRowComponents(
  //   row1,
  //   row2,
  //   row3,
  // );
  const payload = {
    components: [mediaContainer, infoContainer, row1, row2, row3],
    files: [controlsImage],
    flags: MessageFlags.IsComponentsV2,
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

// === YouTube API ===
export async function getYouTubeData(videoId) {
  if (!videoId) return null;

  const url = `https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${videoId}&key=${YT_API_KEY}`;

  const res = await fetch(url).catch(() => null);
  if (!res) return null;

  const data = await res.json().catch(() => null);
  if (!data?.items?.length) return null;

  const snippet = data.items[0].snippet;

  return {
    title: snippet.title,
    channelTitle: snippet.channelTitle,
    channelId: snippet.channelId,
    thumbnail:
      snippet.thumbnails.maxres?.url ||
      snippet.thumbnails.high?.url ||
      snippet.thumbnails.medium?.url ||
      snippet.thumbnails.default?.url,
  };
}

export async function getChannelAvatar(channelId) {
  if (!channelId) return null;

  const url = `https://www.googleapis.com/youtube/v3/channels?part=snippet&id=${channelId}&key=${YT_API_KEY}`;

  const res = await fetch(url).catch(() => null);
  if (!res) return null;

  const data = await res.json().catch(() => null);
  if (!data?.items?.length) return null;

  const snippet = data.items[0].snippet;

  return (
    snippet.thumbnails.high?.url ||
    snippet.thumbnails.medium?.url ||
    snippet.thumbnails.default?.url ||
    null
  );
}

export default updatePlayingMessage;
