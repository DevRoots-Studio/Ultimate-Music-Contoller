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
  Colors,
} from "discord.js";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { emojiComponent, emojiText } from "./emoji.js";

import path from "path";

const YT_API_KEY = process.env.YT_API_KEY;
const STATIC_CONTROLS_PATH = path.resolve("src/Assets/Controls.png");
const THUMBNAIL_ATTACHMENT_NAME = "player-thumbnail.png";
const CONTROLS_ATTACHMENT_NAME = "player-controls.png";
const CONTROLS_WIDTH = 2297;
const CONTROLS_HEIGHT = 305;
const BADGE_BACKGROUND = "rgba(88, 88, 88, 0.92)";
const CONTROL_ICON_COLOR = "#b8b8b8";
const CONTROL_TEXT_COLOR = "#8d8d8d";
const CONTROL_TRACK_COLOR = "#666666";
const CONTROL_FILL_COLOR = "#f6f6f6";

export async function updatePlayingMessage(queue) {
  if (!queue?.textChannel) return;

  const song = queue.songs?.[0];
  if (!song) return;
  const bot = queue._musicBot || null;

  let videoData = song._ytCache ?? null;
  if (!videoData || videoData.likes == null) {
    const fetched = await getYouTubeData(song.id);
    if (fetched) {
      videoData = song._ytCache = { ...videoData, ...fetched };
    }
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

  const mediaContainer = new ContainerBuilder()
    .setAccentColor(Colors.Aqua)
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder().setURL(thumbnailMediaUrl),
      ),
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder().setURL(
          `attachment://${CONTROLS_ATTACHMENT_NAME}`,
        ),
      ),
    );

  const infoContainer = new ContainerBuilder()
    .setAccentColor(Colors.Aqua)
    .addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            `## ${videoData?.title || song.name}\n` +
              `${emojiText(bot, "common.youtube", "📺")} ${videoData?.channelTitle || song.user}\n` +
              `${emojiText(bot, "common.like", "👍")} ${formatCount(videoData?.likes ?? song.likes ?? 0)}`,
          ),
        )
        .setThumbnailAccessory(
          new ThumbnailBuilder().setURL(
            channelImage || "https://i.imgur.com/Default.png",
          ),
        ),
    );

  const makePad = (labels) => {
    const max = Math.max(...labels.map((l) => l.length));
    const space = "\u2800";

    return (text) => {
      const total = max - text.length;
      const left = Math.floor(total / 2);
      const right = total - left;
      return space.repeat(left) + text + space.repeat(right);
    };
  };

  // const pad1 = makePad([
  //   "Previous",
  //   "Back 10s",
  //   "Play",
  //   "Pause",
  //   "Forward",
  //   "Skip",
  // ]);

  // const pad2 = makePad([
  //   "Loop All",
  //   "Loop One",
  //   "Shuffle",
  //   "Autoplay",
  //   "Queue",
  // ]);

  // const pad3 = makePad(["Vol Down", "Vol Up", "Info", "Stop", "Disconnect"]);

  const pad1 = (text) => text;
  const pad2 = (text) => text;
  const pad3 = (text) => text;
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
    btn("player_prev", "player.prev", "⏮️", "off", pad1("Previous")),
    btn("player_rewind10", "player.rewind10", "⏪", "off", pad1("Back 10s")),
    btn(
      "player_pause",
      queue.paused ? "player.play" : "player.pause",
      queue.paused ? "▶️" : "⏸️",
      queue.paused ? "danger" : "on",
      pad1(queue.paused ? "Play" : "Pause"),
    ),
    btn("player_forward10", "player.forward10", "⏩", "off", pad1("Forward")),
    btn("player_skip", "player.skip", "⏭️", "off", pad1("Skip")),
  );

  const row2 = new ActionRowBuilder().addComponents(
    btn(
      "player_loop_queue",
      "player.loop_queue",
      "🔁",
      queue.repeatMode === 2 ? "on" : "off",
      pad2("Loop All"),
    ),
    btn(
      "player_loop_track",
      "player.loop_track",
      "🔂",
      queue.repeatMode === 1 ? "on" : "off",
      pad2("Loop One"),
    ),
    btn("player_shuffle", "player.shuffle", "🔀", "off", pad2("Shuffle")),
    btn(
      "player_autoplay",
      "player.autoplay",
      "🤖",
      queue.autoplay ? "on" : "off",
      pad2("Autoplay"),
    ),
    btn("player_queue", "player.queue", "📑", "off", pad2("Queue")),
  );

  const row3 = new ActionRowBuilder().addComponents(
    btn("player_vol_down", "player.volume_down", "🔉", "off", pad3("Vol Down")),
    btn("player_vol_up", "player.volume_up", "🔊", "off", pad3("Vol Up")),
    btn("player_info", "player.info", "ℹ️", "off", pad3("Info")),
    btn("player_stop", "player.stop", "🛑", "danger", pad3("Stop")),
    btn(
      "player_disconnect",
      "player.disconnect",
      "❌",
      "danger",
      pad3("Disconnect"),
    ),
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
    `part=snippet,contentDetails,statistics&id=${videoId}&key=${YT_API_KEY}`;

  const res = await fetch(url, {
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  if (!res?.ok) return null;

  const data = await res.json().catch(() => null);
  if (!data?.items?.length) return null;

  const item = data.items[0];
  const snippet = item.snippet;
  const durationSeconds = parseYouTubeDuration(item.contentDetails?.duration);
  const likes = normalizeCount(item.statistics?.likeCount);

  return {
    title: snippet.title,
    channelTitle: snippet.channelTitle,
    channelId: snippet.channelId,
    thumbnail:
      snippet.thumbnails.maxres?.url ||
      snippet.thumbnails.high?.url ||
      snippet.thumbnails.medium?.url ||
      snippet.thumbnails.default?.url,
    likes,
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

    const fontSize = Math.max(16, Math.round(canvas.width * 0.019));
    const margin = Math.max(10, Math.round(canvas.width * 0.012));
    const padX = Math.max(10, Math.round(fontSize * 0.34));
    const padY = Math.max(5, Math.round(fontSize * 0.12));
    ctx.font = `700 ${fontSize}px "Segoe UI", Arial`;
    ctx.textBaseline = "middle";

    const textWidth = ctx.measureText(durationText).width;
    const badgeWidth = Math.ceil(textWidth + padX * 2);
    const badgeHeight = Math.ceil(fontSize + padY * 2);
    const badgeX = canvas.width - badgeWidth - margin;
    const badgeY = canvas.height - badgeHeight - margin;

    ctx.fillStyle = BADGE_BACKGROUND;
    drawRoundedRect(
      ctx,
      badgeX,
      badgeY,
      badgeWidth,
      badgeHeight,
      Math.max(6, badgeHeight / 3.5),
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

    const centerX = canvas.width / 2;
    const buttonY = 106;
    drawTransportButton(ctx, centerX - 332, buttonY, 38, "prev");
    drawTransportButton(ctx, centerX - 166, buttonY, 44, "rewind");
    drawTransportButton(
      ctx,
      centerX,
      buttonY,
      56,
      playback.paused ? "play" : "pause",
      true,
    );
    drawTransportButton(ctx, centerX + 166, buttonY, 44, "forward");
    drawTransportButton(ctx, centerX + 332, buttonY, 38, "next");

    const volume = clamp(Number(queue.volume || 0), 0, 100);
    drawVolumeIndicator(ctx, canvas.width - 410, 103, 190, volume);

    const timelineCenterY = 219;
    const timelineFontSize = 34;
    const timelinePadding = 84;
    const currentWidth = measureTimelineText(
      ctx,
      playback.currentText,
      timelineFontSize,
    );
    const durationWidth = measureTimelineText(
      ctx,
      playback.durationText,
      timelineFontSize,
    );
    const progressGap = 42;
    const progressX = timelinePadding + currentWidth + progressGap;
    const progressEndX =
      canvas.width - timelinePadding - durationWidth - progressGap;
    const progressWidth = Math.max(320, progressEndX - progressX);
    const currentX = progressX + progressWidth * playback.progress;

    ctx.lineCap = "round";
    ctx.lineWidth = 9;
    ctx.strokeStyle = CONTROL_TRACK_COLOR;
    ctx.beginPath();
    ctx.moveTo(progressX, timelineCenterY);
    ctx.lineTo(progressX + progressWidth, timelineCenterY);
    ctx.stroke();

    if (playback.progress > 0) {
      ctx.strokeStyle = CONTROL_FILL_COLOR;
      ctx.beginPath();
      ctx.moveTo(progressX, timelineCenterY);
      ctx.lineTo(currentX, timelineCenterY);
      ctx.stroke();
    }

    ctx.font = `600 ${timelineFontSize}px "Segoe UI", Arial`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillStyle = CONTROL_TEXT_COLOR;
    ctx.fillText(playback.currentText, timelinePadding, timelineCenterY);

    ctx.textAlign = "right";
    ctx.fillText(
      playback.durationText,
      canvas.width - timelinePadding,
      timelineCenterY,
    );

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

function normalizeCount(value) {
  if (value == null) return null;
  if (typeof value === "number" && Number.isFinite(value)) return value;

  const parsed = Number(String(value).replace(/[^\d.-]/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

function formatCount(value) {
  const normalized = normalizeCount(value);
  if (normalized == null) return "0";
  return normalized.toLocaleString("en-US");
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

  ctx.fillStyle = emphasize ? CONTROL_FILL_COLOR : CONTROL_ICON_COLOR;
  ctx.strokeStyle = emphasize ? CONTROL_FILL_COLOR : CONTROL_ICON_COLOR;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  if (emphasize) {
    ctx.beginPath();
    ctx.arc(0, 0, size, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#111111";
    ctx.strokeStyle = "#111111";
  }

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
  const triangleWidth = size * 0.8;
  const triangleHeight = size * 0.86;
  const leftX = -size * 0.3;

  ctx.beginPath();
  ctx.moveTo(leftX, 0);
  ctx.lineTo(leftX + triangleWidth, -triangleHeight / 2);
  ctx.lineTo(leftX + triangleWidth, triangleHeight / 2);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.rect(
    leftX - size * 0.26,
    -triangleHeight / 2,
    size * 0.14,
    triangleHeight,
  );
  ctx.fill();
  ctx.restore();
}

function drawSeekIcon(ctx, size, rewind) {
  const glyph = rewind ? "↺" : "↻";
  ctx.save();
  ctx.font = `400 ${Math.round(size * 1.95)}px "Segoe UI Symbol", "Segoe UI", Arial`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(glyph, 0, -size * 0.03);
  ctx.restore();

  ctx.font = `700 ${Math.round(size * 0.42)}px "Segoe UI", Arial`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("10", 0, size * 0.16);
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
  const barHeight = size * 0.94;
  drawRoundedRect(
    ctx,
    -size * 0.42,
    -barHeight / 2,
    barWidth,
    barHeight,
    barWidth / 2,
  );
  ctx.fill();

  drawRoundedRect(
    ctx,
    size * 0.14,
    -barHeight / 2,
    barWidth,
    barHeight,
    barWidth / 2,
  );
  ctx.fill();
}

function drawVolumeIndicator(ctx, x, y, width, volume) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = CONTROL_ICON_COLOR;
  ctx.fillStyle = CONTROL_ICON_COLOR;
  ctx.lineWidth = 5;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  drawVolumeIcon(ctx, 0, 0, volume);

  const barX = 56;
  const safeWidth = Math.max(40, width);
  const fillWidth = safeWidth * (volume / 100);

  ctx.lineWidth = 8;
  ctx.strokeStyle = CONTROL_TRACK_COLOR;
  ctx.beginPath();
  ctx.moveTo(barX, 0);
  ctx.lineTo(barX + safeWidth, 0);
  ctx.stroke();

  if (fillWidth > 0) {
    ctx.strokeStyle = CONTROL_FILL_COLOR;
    ctx.beginPath();
    ctx.moveTo(barX, 0);
    ctx.lineTo(barX + fillWidth, 0);
    ctx.stroke();
  }

  ctx.restore();
}

function drawVolumeIcon(ctx, x, y, volume) {
  const waves = volume <= 0 ? 0 : volume < 34 ? 1 : volume < 67 ? 2 : 3;

  ctx.beginPath();
  ctx.moveTo(x - 22, y - 11);
  ctx.lineTo(x - 10, y - 11);
  ctx.lineTo(x + 2, y - 23);
  ctx.lineTo(x + 2, y + 23);
  ctx.lineTo(x - 10, y + 11);
  ctx.lineTo(x - 22, y + 11);
  ctx.closePath();
  ctx.stroke();

  if (waves === 0) {
    ctx.beginPath();
    ctx.moveTo(x + 12, y - 14);
    ctx.lineTo(x + 28, y + 14);
    ctx.moveTo(x + 28, y - 14);
    ctx.lineTo(x + 12, y + 14);
    ctx.stroke();
    return;
  }

  if (waves >= 1) {
    ctx.beginPath();
    ctx.arc(x + 5, y, 14, -0.9, 0.9);
    ctx.stroke();
  }

  if (waves >= 2) {
    ctx.beginPath();
    ctx.arc(x + 7, y, 24, -0.9, 0.9);
    ctx.stroke();
  }

  if (waves >= 3) {
    ctx.beginPath();
    ctx.arc(x + 9, y, 34, -0.9, 0.9);
    ctx.stroke();
  }
}

function measureTimelineText(ctx, text, fontSize) {
  ctx.save();
  ctx.font = `600 ${fontSize}px "Segoe UI", Arial`;
  const width = ctx.measureText(text).width;
  ctx.restore();
  return Math.ceil(width);
}

export default updatePlayingMessage;
