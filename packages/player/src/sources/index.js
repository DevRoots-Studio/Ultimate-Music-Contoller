import Config from "@umc/core/config/config.js";
import { invalid, notFound } from "@umc/core/utils/errors.js";
import logger from "@umc/core/utils/logger.js";
import { assertPublicUrl, openDirect, readDirect } from "./direct.js";
import { isSpotifyUrl, readSpotify } from "./Spotify.js";
import { track } from "./track.js";
import { parseYouTubeUrl, YouTube } from "./YouTube.js";
import { YtDlp } from "./YtDlp.js";

const MAX_QUERY = 500;
/** Addresses of streams last for hours, but not for all sites. */
const STREAM_CACHE_MS = 30 * 60_000;
const STREAM_CACHE_SIZE = 500;
/** Every site that yt-dlp knows, but not its guessing on unknown ones: that would open anything. */
const KNOWN_SITES = ["--ies", "all,-generic"];
/** Words of a video that isn't the song itself. */
const VARIANT = /\b(live|cover|remix|karaoke|instrumental|sped up|slowed|nightcore|8d|reaction)\b/i;

/** Finds songs and their streams. All bots of a process share one. */
export class Sources {
  constructor({ ytDlp = new YtDlp(), youTube = new YouTube({ ytDlp }) } = {}) {
    this.ytDlp = ytDlp;
    this.youTube = youTube;
    this.streams = new Map();
  }

  /**
   * What someone means by a link or by words.
   * @returns {Promise<{ name: string | null, tracks: import("./track.js").Track[] }>}
   *   `name` is set for playlists
   */
  async resolve(input) {
    const query = String(input ?? "")
      .trim()
      .replace(/^<(.+)>$/, "$1");
    if (!query) throw invalid("Tell me what to play: a name or a link.");
    if (query.length > MAX_QUERY) throw invalid("That is too long to search for.");
    if (!/^https?:\/\//i.test(query)) {
      const [first] = await this.youTube.search(query, 5);
      if (!first) throw notFound("Nothing was found. Try other words.");
      return { name: null, tracks: [first] };
    }
    if (!URL.canParse(query)) throw invalid("That link isn't complete.");

    const youTube = parseYouTubeUrl(query);
    if (youTube) return this._youTube(youTube);
    if (isSpotifyUrl(query)) {
      const { name, tracks } = await readSpotify(query);
      return { name: tracks.length > 1 ? name : null, tracks };
    }
    return this._site(query);
  }

  search(query, limit = 10) {
    return this.youTube.search(String(query).slice(0, MAX_QUERY), limit);
  }

  suggest(text) {
    return this.youTube.suggest(text);
  }

  /**
   * The address of the sound. Asking takes seconds, so the player asks early for the next song.
   * @param {{ fresh?: boolean }} [options] `fresh` when the last address didn't work
   */
  stream(song, { fresh = false } = {}) {
    const cached = this.streams.get(song.url);
    if (cached && !fresh && cached.until > Date.now()) return cached.work;
    if (this.streams.size >= STREAM_CACHE_SIZE) {
      this.streams.delete(this.streams.keys().next().value);
    }
    const work = this._stream(song);
    const entry = { work, until: Date.now() + STREAM_CACHE_MS };
    this.streams.set(song.url, entry);
    work.catch(() => {
      if (this.streams.get(song.url) === entry) this.streams.delete(song.url);
    });
    return work;
  }

  async _stream(song) {
    if (song.source === "file") return { ...(await openDirect(song.url)), live: song.live };
    const target = song.source === "spotify" ? await this._match(song) : song;
    const videoId = parseYouTubeUrl(target.url)?.videoId;
    const itag = Config.YOUTUBE.PREFERRED_ITAG;
    const format = videoId && /^\d+$/.test(itag ?? "") ? `${itag}/ba/ba*/b` : "ba/ba*/b";
    const data = await this.ytDlp.json(target.url, [
      ...["--no-playlist", "--format", format],
      ...(videoId ? [] : KNOWN_SITES),
    ]);
    if (!/^https?:/.test(data.url ?? "")) throw new Error("yt-dlp gave no address");
    return { url: data.url, headers: data.http_headers ?? {}, live: Boolean(data.is_live) };
  }

  /** A song that fits after this one and hasn't played recently. */
  async related(song, seen = new Set()) {
    const base = song.source === "spotify" ? await this._match(song) : song;
    const videoId = parseYouTubeUrl(base.url)?.videoId;
    const candidates = videoId
      ? await this.youTube.related(videoId)
      : await this.youTube.search(`${song.artist} ${song.title}`, 10);
    const fitting = candidates.filter(
      (entry) =>
        !seen.has(entry.url) &&
        entry.url !== base.url &&
        !entry.live &&
        entry.duration > 60 &&
        entry.duration < 15 * 60,
    );
    return fitting[Math.floor(Math.random() * Math.min(4, fitting.length))] ?? null;
  }

  async _youTube({ videoId, listId }) {
    if (listId) {
      try {
        const { name, tracks } = await this.youTube.playlist(listId, videoId);
        // A link to a video inside a list starts at that video.
        const start = videoId ? tracks.findIndex((entry) => entry.url.endsWith(videoId)) : 0;
        return { name: name ?? "Playlist", tracks: tracks.slice(Math.max(0, start)) };
      } catch (error) {
        if (!videoId) throw error;
        logger.debug(`The list doesn't open, only the video: ${error.message}`, "Sources");
      }
    }
    if (!videoId) throw invalid("That YouTube link has no video.");
    return { name: null, tracks: [await this.youTube.video(videoId)] };
  }

  async _site(link) {
    await assertPublicUrl(link);
    const direct = await readDirect(link).catch((error) => {
      if (error.code === "INVALID") throw error;
      return null;
    });
    if (direct) return { name: null, tracks: [direct] };

    let data;
    try {
      data = await this.ytDlp.json(link, [
        ...KNOWN_SITES,
        ...["--flat-playlist", "--playlist-end", "200"],
      ]);
    } catch (error) {
      if (error.code) throw error;
      throw invalid("Nothing playable is behind that link.");
    }
    const entries = data._type === "playlist" ? (data.entries ?? []) : [data];
    const tracks = entries
      .filter((entry) => /^https?:/.test(entry?.webpage_url ?? entry?.url ?? ""))
      .map((entry) =>
        track({
          url: entry.webpage_url ?? entry.url,
          title: entry.title ?? entry.id,
          artist: entry.artist ?? entry.uploader ?? entry.channel,
          duration: entry.duration,
          thumbnail: entry.thumbnail ?? entry.thumbnails?.at(-1)?.url,
          live: entry.is_live,
          source: "web",
        }),
      );
    if (tracks.length === 0) throw notFound("Nothing playable is behind that link.");
    return { name: data._type === "playlist" ? (data.title ?? "Playlist") : null, tracks };
  }

  /** The YouTube video closest to a song that is known by name and length. */
  async _match(song) {
    const found = await this.youTube.search(`${song.artist} ${song.title}`, 6);
    if (found.length === 0) {
      throw Object.assign(new Error("No matching video"), { permanent: true });
    }
    const wantsVariant = VARIANT.test(song.title);
    const score = (entry, index) =>
      Math.min(60, Math.abs(entry.duration - song.duration)) +
      index * 3 +
      (!wantsVariant && VARIANT.test(entry.title) ? 40 : 0) +
      (entry.live ? 100 : 0);
    return found
      .map((entry, index) => ({ entry, score: score(entry, index) }))
      .sort((a, b) => a.score - b.score)[0].entry;
  }
}
