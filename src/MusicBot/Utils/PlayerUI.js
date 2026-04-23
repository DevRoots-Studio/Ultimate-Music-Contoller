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
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { emojiComponent } from "./emoji.js";

import path from "path";

const YT_API_KEY = process.env.YT_API_KEY;
const STATIC_CONTROLS_PATH = path.resolve("src/Assets/Controls.png");
const THUMBNAIL_ATTACHMENT_NAME = "player-thumbnail.png";
const CONTROLS_ATTACHMENT_NAME = "player-controls.png";
const CONTROLS_WIDTH = 2297;
const CONTROLS_HEIGHT = 305;
const PANEL_ACCENT = "#ff0033";

export async function updatePlayingMessage(queue) {
  if (!queue?.textChannel) return;

  const song = queue.songs?.[0];
  if (!song) return;
  const bot = queue._musicBot || null;

  let videoData = song._ytCache ?? null;
  if (!videoData) {
    const fetched = await getYouTubeData(song.id);
    if (fetched) videoData = song._ytCache = fetched;
  }

  const thumbnailUrl = videoData?.thumbnail || song.thumbnail;
  if (!thumbnailUrl) return;

  const channelId = videoData?.channelId || song.channelId;
  let channelImage = song._ytChannelAvatar;
  if (!channelImage && channelId) {
    channelImage = await getChannelAvatar(channelId);
    song._ytChannelAvatar = channelImage;
  }

  const playback = getPlaybackSnapshot(queue, videoData);
  const durationBadge =
    videoData?.durationText ||
    song.formattedDuration ||
    formatTimestamp(playback.durationSeconds) ||
    "0:00";

  const thumbnailAttachment = await buildThumbnailAttachment(
    song,
    thumbnailUrl,
    durationBadge,
  );
  const controlsAttachment = await buildControlsAttachment(queue, playback);

  const mediaFiles = [];
  const thumbnailMediaUrl = thumbnailAttachment
    ? `attachment://${THUMBNAIL_ATTACHMENT_NAME}`
    : thumbnailUrl;

  if (thumbnailAttachment) {
    mediaFiles.push(thumbnailAttachment);
  }

  if (controlsAttachment) {
    mediaFiles.push(controlsAttachment);
  } else {
    mediaFiles.push(createStaticControlsAttachment());
  }

  const mediaContainer = new ContainerBuilder().addMediaGalleryComponents(
    new MediaGalleryBuilder().addItems(
      new MediaGalleryItemBuilder().setURL(thumbnailMediaUrl),
    ),
    new MediaGalleryBuilder().addItems(
      new MediaGalleryItemBuilder().setURL(
        `attachment://${CONTROLS_ATTACHMENT_NAME}`,
      ),
    ),
  );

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

  const btn = (id, key, fallback, state = "off", label = undefined) =>
    (() => {
      const button = new ButtonBuilder()
        .setCustomId(id)
        .setEmoji(emojiComponent(bot, key, fallback))
        .setStyle(
          state === "on"
            ? ButtonStyle.Success
            : state === "danger"
              ? ButtonStyle.Danger
              : ButtonStyle.Secondary,
        );

      if (label) {
        button.setLabel(label);
      }

      return button;
    })();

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

  const payload = {
    components: [mediaContainer, infoContainer, row1, row2, row3],
    files: mediaFiles,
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

export async function getYouTubeData(videoId) {
  if (!videoId || !YT_API_KEY) return null;

  const url =
    `https://www.googleapis.com/youtube/v3/videos?` +
    `part=snippet,contentDetails&id=${videoId}&key=${YT_API_KEY}`;

  const res = await fetch(url, {
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  if (!res?.ok) return null;

  const data = await res.json().catch(() => null);
  if (!data?.items?.length) return null;

  const item = data.items[0];
  const snippet = item.snippet;
  const durationSeconds = parseYouTubeDuration(item.contentDetails?.duration);

  return {
    title: snippet.title,
    channelTitle: snippet.channelTitle,
    channelId: snippet.channelId,
    thumbnail:
      snippet.thumbnails.maxres?.url ||
      snippet.thumbnails.high?.url ||
      snippet.thumbnails.medium?.url ||
      snippet.thumbnails.default?.url,
    durationSeconds,
    durationText: durationSeconds ? formatTimestamp(durationSeconds) : null,
  };
}

export async function getChannelAvatar(channelId) {
  if (!channelId || !YT_API_KEY) return null;

  const url =
    `https://www.googleapis.com/youtube/v3/channels?` +
    `part=snippet&id=${channelId}&key=${YT_API_KEY}`;

  const res = await fetch(url, {
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  if (!res?.ok) return null;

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

async function buildThumbnailAttachment(song, thumbnailUrl, durationText) {
  if (!thumbnailUrl || !durationText) return null;

  const cached = song._playerUiThumbnailCache;
  if (
    cached?.url === thumbnailUrl &&
    cached?.durationText === durationText &&
    Buffer.isBuffer(cached.png)
  ) {
    return new AttachmentBuilder(Buffer.from(cached.png), {
      name: THUMBNAIL_ATTACHMENT_NAME,
    });
  }

  try {
    const imageBuffer = await fetchImageBuffer(thumbnailUrl);
    if (!imageBuffer) return null;

    const image = await loadImage(imageBuffer);
    const canvas = createCanvas(image.width, image.height);
    const ctx = canvas.getContext("2d");

    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);

    const gradient = ctx.createLinearGradient(
      0,
      canvas.height * 0.62,
      0,
      canvas.height,
    );
    gradient.addColorStop(0, "rgba(0, 0, 0, 0)");
    gradient.addColorStop(1, "rgba(0, 0, 0, 0.52)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, canvas.height * 0.62, canvas.width, canvas.height * 0.38);

    const fontSize = Math.max(28, Math.round(canvas.width * 0.032));
    const margin = Math.max(18, Math.round(canvas.width * 0.02));
    const padX = Math.max(14, Math.round(fontSize * 0.38));
    const padY = Math.max(10, Math.round(fontSize * 0.2));
    ctx.font = `700 ${fontSize}px "Segoe UI", Arial`;
    ctx.textBaseline = "middle";

    const textWidth = ctx.measureText(durationText).width;
    const badgeWidth = Math.ceil(textWidth + padX * 2);
    const badgeHeight = Math.ceil(fontSize + padY * 2);
    const badgeX = canvas.width - badgeWidth - margin;
    const badgeY = canvas.height - badgeHeight - margin;

    ctx.fillStyle = "rgba(15, 15, 15, 0.92)";
    drawRoundedRect(
      ctx,
      badgeX,
      badgeY,
      badgeWidth,
      badgeHeight,
      badgeHeight / 3,
    );
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.fillText(durationText, badgeX + padX, badgeY + badgeHeight / 2 + 1);

    const png = Buffer.from(await canvas.encode("png"));
    song._playerUiThumbnailCache = {
      url: thumbnailUrl,
      durationText,
      png,
    };

    return new AttachmentBuilder(Buffer.from(png), {
      name: THUMBNAIL_ATTACHMENT_NAME,
    });
  } catch (error) {
    console.warn(`[PlayerUI] Thumbnail render failed: ${error.message}`);
    return null;
  }
}

async function buildControlsAttachment(queue, playback) {
  try {
    const canvas = createCanvas(CONTROLS_WIDTH, CONTROLS_HEIGHT);
    const ctx = canvas.getContext("2d");

    const background = ctx.createLinearGradient(0, 0, 0, canvas.height);
    background.addColorStop(0, "#1a1a1a");
    background.addColorStop(1, "#111111");
    ctx.fillStyle = background;
    drawRoundedRect(ctx, 0, 0, canvas.width, canvas.height, 22);
    ctx.fill();

    ctx.fillStyle = "rgba(255, 255, 255, 0.03)";
    drawRoundedRect(ctx, 16, 16, canvas.width - 32, canvas.height - 32, 18);
    ctx.fill();

    ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, 1, 1, canvas.width - 2, canvas.height - 2, 22);
    ctx.stroke();

    const progressX = 114;
    const progressY = 244;
    const progressWidth = canvas.width - progressX * 2;
    const progressHeight = 12;
    const currentX = progressX + progressWidth * playback.progress;

    ctx.fillStyle = "rgba(255, 255, 255, 0.18)";
    drawRoundedRect(
      ctx,
      progressX,
      progressY,
      progressWidth,
      progressHeight,
      progressHeight / 2,
    );
    ctx.fill();

    const playedWidth = Math.max(progressHeight, currentX - progressX);
    ctx.fillStyle = PANEL_ACCENT;
    drawRoundedRect(
      ctx,
      progressX,
      progressY,
      Math.min(progressWidth, playedWidth),
      progressHeight,
      progressHeight / 2,
    );
    ctx.fill();

    ctx.beginPath();
    ctx.arc(currentX, progressY + progressHeight / 2, 9, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();

    ctx.fillStyle = "#f5f5f5";
    ctx.font = `600 28px "Segoe UI", Arial`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillText(playback.currentText, progressX, 209);

    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
    ctx.fillText(playback.durationText, canvas.width - progressX, 209);

    const centerX = canvas.width / 2;
    const buttonY = 118;
    drawTransportButton(ctx, centerX - 314, buttonY, 40, "prev");
    drawTransportButton(ctx, centerX - 152, buttonY, 48, "rewind");
    drawTransportButton(
      ctx,
      centerX,
      buttonY,
      62,
      playback.paused ? "play" : "pause",
      true,
    );
    drawTransportButton(ctx, centerX + 152, buttonY, 48, "forward");
    drawTransportButton(ctx, centerX + 314, buttonY, 40, "next");

    drawSecondaryIcon(ctx, canvas.width - 340, buttonY, "volume");
    drawSecondaryIcon(ctx, canvas.width - 250, buttonY, "captions");
    drawSecondaryIcon(ctx, canvas.width - 160, buttonY, "settings");

    if (playback.paused) {
      drawStatusPill(ctx, canvas.width - 620, 82, 178, 70, "PAUSED");
    } else {
      drawStatusPill(
        ctx,
        canvas.width - 620,
        82,
        220,
        70,
        playback.progress >= 1 ? "SYNCED" : "NOW PLAYING",
      );
    }

    const volumeText = `${Math.max(0, Math.min(100, Number(queue.volume || 0)))}%`;
    ctx.font = `600 24px "Segoe UI", Arial`;
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(255, 255, 255, 0.7)";
    ctx.fillText(volumeText, canvas.width - 390, 180);

    const png = Buffer.from(await canvas.encode("png"));
    return new AttachmentBuilder(Buffer.from(png), {
      name: CONTROLS_ATTACHMENT_NAME,
    });
  } catch (error) {
    console.warn(`[PlayerUI] Controls render failed: ${error.message}`);
    return null;
  }
}

function getPlaybackSnapshot(queue, videoData) {
  const song = queue?.songs?.[0];
  const durationSeconds = normalizeDuration(
    song?.duration ?? videoData?.durationSeconds ?? 0,
  );

  let currentSeconds = Number(
    queue?.currentTime ?? song?._lastKnownPlaybackSeconds ?? 0,
  );
  if (!Number.isFinite(currentSeconds)) {
    currentSeconds = 0;
  }

  const clampedCurrent =
    durationSeconds > 0
      ? clamp(currentSeconds, 0, durationSeconds)
      : Math.max(0, currentSeconds);

  return {
    paused: Boolean(queue?.paused),
    currentSeconds: clampedCurrent,
    durationSeconds,
    progress:
      durationSeconds > 0 ? clamp(clampedCurrent / durationSeconds, 0, 1) : 0,
    currentText: formatTimestamp(clampedCurrent),
    durationText:
      song?.formattedDuration ||
      videoData?.durationText ||
      formatTimestamp(durationSeconds) ||
      "0:00",
  };
}

function createStaticControlsAttachment() {
  return new AttachmentBuilder(STATIC_CONTROLS_PATH, {
    name: CONTROLS_ATTACHMENT_NAME,
  });
}

async function fetchImageBuffer(url) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);

  if (!res?.ok) return null;
  const arrayBuffer = await res.arrayBuffer().catch(() => null);
  return arrayBuffer ? Buffer.from(arrayBuffer) : null;
}

function normalizeDuration(value) {
  if (Number.isFinite(value)) return Math.max(0, Number(value));
  if (typeof value !== "string") return 0;

  const trimmed = value.trim();
  if (!trimmed) return 0;

  if (/^\d+$/.test(trimmed)) {
    return Math.max(0, Number(trimmed));
  }

  const parts = trimmed.split(":").map((part) => Number(part));
  if (parts.some((part) => !Number.isFinite(part))) return 0;

  let total = 0;
  for (const part of parts) {
    total = total * 60 + part;
  }
  return Math.max(0, total);
}

function formatTimestamp(totalSeconds) {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return "0:00";

  const safeSeconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }

  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function parseYouTubeDuration(value) {
  if (!value || typeof value !== "string") return 0;

  const days = Number(/(\d+)D/i.exec(value)?.[1] || 0);
  const hours = Number(/(\d+)H/i.exec(value)?.[1] || 0);
  const minutes = Number(/(\d+)M/i.exec(value)?.[1] || 0);
  const seconds = Number(/(\d+)S/i.exec(value)?.[1] || 0);
  return days * 86400 + hours * 3600 + minutes * 60 + seconds;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function drawRoundedRect(ctx, x, y, width, height, radius) {
  const safeRadius = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + safeRadius, y);
  ctx.lineTo(x + width - safeRadius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + safeRadius);
  ctx.lineTo(x + width, y + height - safeRadius);
  ctx.quadraticCurveTo(
    x + width,
    y + height,
    x + width - safeRadius,
    y + height,
  );
  ctx.lineTo(x + safeRadius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - safeRadius);
  ctx.lineTo(x, y + safeRadius);
  ctx.quadraticCurveTo(x, y, x + safeRadius, y);
  ctx.closePath();
}

function drawTransportButton(ctx, cx, cy, size, type, emphasize = false) {
  ctx.save();
  ctx.translate(cx, cy);

  const haloRadius = emphasize ? size + 18 : size + 10;
  ctx.fillStyle = emphasize
    ? "rgba(255, 255, 255, 0.12)"
    : "rgba(255, 255, 255, 0.06)";
  ctx.beginPath();
  ctx.arc(0, 0, haloRadius, 0, Math.PI * 2);
  ctx.fill();

  if (emphasize) {
    ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, haloRadius, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.fillStyle = "#f8f8f8";
  ctx.strokeStyle = "#f8f8f8";
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  switch (type) {
    case "prev":
      drawSkipIcon(ctx, size, true);
      break;
    case "next":
      drawSkipIcon(ctx, size, false);
      break;
    case "rewind":
      drawSeekIcon(ctx, size, true);
      break;
    case "forward":
      drawSeekIcon(ctx, size, false);
      break;
    case "play":
      drawPlayIcon(ctx, size);
      break;
    case "pause":
      drawPauseIcon(ctx, size);
      break;
    default:
      break;
  }

  ctx.restore();
}

function drawSkipIcon(ctx, size, previous) {
  const direction = previous ? 1 : -1;
  ctx.save();
  ctx.scale(direction, 1);
  const triangleWidth = size * 0.7;
  const triangleHeight = size * 0.88;
  const leftX = -size * 0.65;

  ctx.beginPath();
  ctx.moveTo(leftX, 0);
  ctx.lineTo(leftX + triangleWidth, -triangleHeight / 2);
  ctx.lineTo(leftX + triangleWidth, triangleHeight / 2);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(leftX + triangleWidth * 0.76, 0);
  ctx.lineTo(leftX + triangleWidth * 1.76, -triangleHeight / 2);
  ctx.lineTo(leftX + triangleWidth * 1.76, triangleHeight / 2);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.rect(
    leftX - size * 0.28,
    -triangleHeight / 2,
    size * 0.16,
    triangleHeight,
  );
  ctx.fill();
  ctx.restore();
}

function drawSeekIcon(ctx, size, rewind) {
  ctx.lineWidth = size * 0.11;
  ctx.beginPath();
  if (rewind) {
    ctx.arc(0, 0, size * 0.82, Math.PI * 0.18, Math.PI * 1.62, true);
  } else {
    ctx.arc(0, 0, size * 0.82, Math.PI * 0.82, Math.PI * 0.38, true);
  }
  ctx.stroke();

  ctx.beginPath();
  if (rewind) {
    ctx.moveTo(-size * 0.82, -size * 0.18);
    ctx.lineTo(-size * 1.08, -size * 0.72);
    ctx.lineTo(-size * 0.52, -size * 0.62);
  } else {
    ctx.moveTo(size * 0.82, -size * 0.18);
    ctx.lineTo(size * 1.08, -size * 0.72);
    ctx.lineTo(size * 0.52, -size * 0.62);
  }
  ctx.stroke();

  ctx.font = `700 ${Math.round(size * 0.86)}px "Segoe UI", Arial`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("10", 0, size * 0.05);
}

function drawPlayIcon(ctx, size) {
  ctx.beginPath();
  ctx.moveTo(-size * 0.36, -size * 0.56);
  ctx.lineTo(size * 0.58, 0);
  ctx.lineTo(-size * 0.36, size * 0.56);
  ctx.closePath();
  ctx.fill();
}

function drawPauseIcon(ctx, size) {
  const barWidth = size * 0.28;
  const barHeight = size * 1.02;
  drawRoundedRect(
    ctx,
    -size * 0.52,
    -barHeight / 2,
    barWidth,
    barHeight,
    barWidth / 2,
  );
  ctx.fill();

  drawRoundedRect(
    ctx,
    size * 0.24,
    -barHeight / 2,
    barWidth,
    barHeight,
    barWidth / 2,
  );
  ctx.fill();
}

function drawSecondaryIcon(ctx, cx, cy, type) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.78)";
  ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
  ctx.lineWidth = 5;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  if (type === "volume") {
    ctx.beginPath();
    ctx.moveTo(-20, -12);
    ctx.lineTo(-6, -12);
    ctx.lineTo(8, -26);
    ctx.lineTo(8, 26);
    ctx.lineTo(-6, 12);
    ctx.lineTo(-20, 12);
    ctx.closePath();
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(12, 0, 16, -0.9, 0.9);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(12, 0, 26, -0.9, 0.9);
    ctx.stroke();
  }

  if (type === "captions") {
    drawRoundedRect(ctx, -28, -18, 56, 36, 9);
    ctx.stroke();
    ctx.font = `700 18px "Segoe UI", Arial`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("CC", 0, 1);
  }

  if (type === "settings") {
    for (let i = 0; i < 8; i += 1) {
      const angle = (Math.PI / 4) * i;
      const inner = 16;
      const outer = 28;
      ctx.beginPath();
      ctx.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
      ctx.lineTo(Math.cos(angle) * outer, Math.sin(angle) * outer);
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 6, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawStatusPill(ctx, x, y, width, height, label) {
  ctx.save();
  ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
  drawRoundedRect(ctx, x, y, width, height, height / 2);
  ctx.fill();

  ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, x, y, width, height, height / 2);
  ctx.stroke();

  ctx.fillStyle = label === "PAUSED" ? "#ffdd57" : "#ffffff";
  ctx.font = `700 28px "Segoe UI", Arial`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, x + width / 2, y + height / 2 + 1);
  ctx.restore();
}

export default updatePlayingMessage;
