import fs from "node:fs/promises";
import { Innertube, Log } from "youtubei.js";
import Config from "@umc/core/config/config.js";
import { notFound } from "@umc/core/utils/errors.js";
import logger from "@umc/core/utils/logger.js";
import { withTimeout } from "@umc/core/utils/helpers.js";
import { parseClock, track } from "./track.js";

// Its parser reports every new part of YouTube's pages as an error.
Log.setLevel(Log.Level.NONE);

const TIMEOUT_MS = 15_000;
const SESSION_MS = 6 * 60 * 60_000;
const MAX_PLAYLIST = 500;
const HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
  "youtu.be",
]);
const VIDEO_ID = /^[\w-]{11}$/;

/** @returns {{ videoId: string | null, listId: string | null } | null} null when it isn't YouTube */
export function parseYouTubeUrl(value) {
  if (!URL.canParse(value)) return null;
  const url = new URL(value);
  if (!HOSTS.has(url.hostname.toLowerCase())) return null;
  const parts = url.pathname.split("/").filter(Boolean);
  const candidate =
    url.hostname === "youtu.be"
      ? parts[0]
      : ["shorts", "live", "embed", "v"].includes(parts[0])
        ? parts[1]
        : url.searchParams.get("v");
  const list = url.searchParams.get("list");
  return {
    videoId: VIDEO_ID.test(candidate ?? "") ? candidate : null,
    listId: /^[\w-]{10,}$/.test(list ?? "") ? list : null,
  };
}

const watchUrl = (id) => `https://www.youtube.com/watch?v=${id}`;
const thumbnailOf = (id) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

/** The Cookie header for YouTube from a cookies.txt file. */
export function cookieHeader(text) {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^#HttpOnly_/, ""))
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => line.split("\t"))
    .filter((fields) => fields.length >= 7 && /(^|\.)youtube\.com$/.test(fields[0]))
    .map((fields) => `${fields[5]}=${fields[6]}`)
    .join("; ");
}

/** YouTube describes a video in different shapes, depending on the page. */
export function toTrack(item) {
  if (item?.type === "LockupView") {
    if (item.content_type !== "VIDEO" || !VIDEO_ID.test(item.content_id ?? "")) return null;
    const badges = (item.content_image?.overlays ?? []).flatMap((overlay) => overlay.badges ?? []);
    const clock = badges.map((badge) => parseClock(badge.text)).find((value) => value !== null);
    const row = item.metadata?.metadata?.metadata_rows?.[0];
    return track({
      url: watchUrl(item.content_id),
      title: item.metadata?.title?.text,
      artist: row?.metadata_parts?.[0]?.text?.text,
      duration: clock,
      thumbnail: thumbnailOf(item.content_id),
      live: badges.some((badge) => /live/i.test(badge.badge_style ?? "")),
      source: "youtube",
    });
  }
  const id = item?.video_id ?? item?.id;
  if (!VIDEO_ID.test(id ?? "")) return null;
  if (item.is_upcoming || item.upcoming) return null;
  return track({
    url: watchUrl(id),
    title: item.title?.text ?? item.title,
    artist: item.author?.name,
    duration: item.duration?.seconds ?? parseClock(item.length_text?.text) ?? 0,
    thumbnail: thumbnailOf(id),
    live: item.is_live,
    source: "youtube",
  });
}

/** Searches, videos, playlists and similar songs, without an API key. */
export class YouTube {
  constructor({ ytDlp }) {
    this.ytDlp = ytDlp;
    this.session = null;
    this.sessionUntil = 0;
  }

  async search(query, limit = 10) {
    try {
      const client = await this._client();
      const result = await withTimeout(client.search(query, { type: "video" }), TIMEOUT_MS);
      const tracks = [...(result.videos ?? result.results ?? [])].map(toTrack).filter(Boolean);
      if (tracks.length > 0) return tracks.slice(0, limit);
    } catch (error) {
      logger.debug(`Search falls back to yt-dlp: ${error.message}`, "YouTube");
    }
    const data = await this.ytDlp.json(`ytsearch${limit}:${query}`, ["--flat-playlist"]);
    return (data.entries ?? []).map((entry) => this._fromYtDlp(entry)).filter(Boolean);
  }

  /** What YouTube would complete the text to. */
  async suggest(text) {
    const client = await this._client();
    return withTimeout(client.getSearchSuggestions(text), 2_000);
  }

  async video(id) {
    try {
      const client = await this._client();
      const { basic_info: info } = await withTimeout(client.getBasicInfo(id), TIMEOUT_MS);
      if (info?.title) {
        return track({
          url: watchUrl(id),
          title: info.title,
          artist: info.author,
          duration: info.duration,
          thumbnail: thumbnailOf(id),
          live: info.is_live,
          source: "youtube",
        });
      }
    } catch (error) {
      logger.debug(`Video ${id} falls back to yt-dlp: ${error.message}`, "YouTube");
    }
    const found = this._fromYtDlp(await this.ytDlp.json(watchUrl(id), ["--no-playlist"]));
    if (!found) throw notFound("That video can't be played.");
    return found;
  }

  /** @returns {Promise<{ name: string, tracks: import("./track.js").Track[] }>} */
  async playlist(listId, videoId = null) {
    // Mixes are made for one viewer and can't be read as a playlist.
    if (listId.startsWith("RD") && videoId) {
      const [first, rest] = await Promise.all([this.video(videoId), this.related(videoId)]);
      return { name: `Mix: ${first.title}`, tracks: [first, ...rest] };
    }
    try {
      const client = await this._client();
      let page = await withTimeout(client.getPlaylist(listId), TIMEOUT_MS);
      const name = page.info?.title;
      const tracks = [];
      for (;;) {
        tracks.push(...page.items.map(toTrack).filter(Boolean));
        if (!page.has_continuation || tracks.length >= MAX_PLAYLIST) break;
        page = await withTimeout(page.getContinuation(), TIMEOUT_MS);
      }
      if (tracks.length > 0) return { name, tracks: tracks.slice(0, MAX_PLAYLIST) };
    } catch (error) {
      logger.debug(`Playlist ${listId} falls back to yt-dlp: ${error.message}`, "YouTube");
    }
    const data = await this.ytDlp.json(`https://www.youtube.com/playlist?list=${listId}`, [
      ...["--flat-playlist", "--playlist-end", String(MAX_PLAYLIST)],
    ]);
    const tracks = (data.entries ?? []).map((entry) => this._fromYtDlp(entry)).filter(Boolean);
    if (tracks.length === 0) throw notFound("That playlist is empty or private.");
    return { name: data.title, tracks };
  }

  /** What YouTube plays after a video. */
  async related(videoId) {
    const client = await this._client();
    const info = await withTimeout(client.getInfo(videoId), TIMEOUT_MS);
    return (info.watch_next_feed ?? []).map(toTrack).filter(Boolean);
  }

  _fromYtDlp(entry) {
    if (!VIDEO_ID.test(entry?.id ?? "") || /^\[(private|deleted)/i.test(entry.title ?? "")) {
      return null;
    }
    return track({
      url: watchUrl(entry.id),
      title: entry.title,
      artist: entry.channel ?? entry.uploader,
      duration: entry.duration,
      thumbnail: thumbnailOf(entry.id),
      live: entry.live_status === "is_live",
      source: "youtube",
    });
  }

  /** Sessions get old, so a new one is made a few times a day. */
  async _client() {
    if (!this.session || Date.now() > this.sessionUntil) {
      this.sessionUntil = Date.now() + SESSION_MS;
      const session = this._create();
      session.catch(() => {
        if (this.session === session) this.session = null;
      });
      this.session = session;
    }
    return this.session;
  }

  async _create() {
    const file = Config.YOUTUBE.COOKIES_PATH;
    const text = file ? await fs.readFile(file, "utf8").catch(() => "") : "";
    const cookie = cookieHeader(text) || undefined;
    return withTimeout(Innertube.create({ cookie, retrieve_player: false }), 30_000);
  }
}
