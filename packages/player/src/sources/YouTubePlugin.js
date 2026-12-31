import { ExtractorPlugin, Song, Playlist, DisTubeError } from "distube";
import { Innertube, Platform } from "youtubei.js";
import { json as ytDlpJson } from "@distube/yt-dlp";
import { isYoutubeUrl } from "./isYoutubeURL.js";
import logger from "@umc/core/utils/logger.js";
import fs from "fs";

Platform.shim.eval = async (data, env) => {
  const properties = [];
  if (env.n) properties.push(`n: exportedVars.nFunction("${env.n}")`);
  if (env.sig) properties.push(`sig: exportedVars.sigFunction("${env.sig}")`);
  const code = `${data.output}\nreturn { ${properties.join(", ")} }`;
  return new Function(code)();
};

const SEARCH_LOG_MODULE = "YouTubePlugin";
const SEARCH_HYDRATION_ATTEMPTS = [
  { label: "WEB_EMBEDDED", options: { client: "WEB_EMBEDDED" } },
  { label: "default-session", options: {} },
];
const PLAYBACK_BASIC_INFO_ATTEMPTS = [
  { label: "WEB_EMBEDDED", options: { client: "WEB_EMBEDDED" } },
  { label: "WEB", options: { client: "WEB" } },
  { label: "MWEB", options: { client: "MWEB" } },
];
const STREAMING_ATTEMPTS = [
  { label: "MWEB", options: { client: "MWEB" } },
  { label: "WEB", options: { client: "WEB" } },
  { label: "WEB_EMBEDDED", options: { client: "WEB_EMBEDDED" } },
];
const MAX_SEARCH_CANDIDATES = 5;

function parsePreferredItag(value) {
  if (value == null || value === "") return undefined;
  if (value === false) return null;

  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (!normalized) return undefined;
    if (
      normalized === "auto" ||
      normalized === "best" ||
      normalized === "default" ||
      normalized === "off" ||
      normalized === "none" ||
      normalized === "false"
    ) {
      return null;
    }

    const parsed = Number.parseInt(normalized, 10);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
  }

  if (typeof value === "number" && Number.isInteger(value) && value > 0) {
    return value;
  }

  return undefined;
}

function resolvePreferredItag(configs) {
  const configCandidates = [
    configs?.preferred_itag,
    configs?.preferredItag,
    configs?.youtube_preferred_itag,
    configs?.youtubePreferredItag,
  ];

  for (const candidate of configCandidates) {
    const parsed = parsePreferredItag(candidate);
    if (parsed !== undefined) return parsed;
  }

  const envCandidates = [
    process.env.YT_PREFERRED_ITAG,
    process.env.YOUTUBE_PREFERRED_ITAG,
  ];

  for (const candidate of envCandidates) {
    const parsed = parsePreferredItag(candidate);
    if (parsed !== undefined) return parsed;
  }

  return null;
}

function cacheResolvedStreamUrl(song, streamUrl, extractorLabel) {
  if (!song || typeof streamUrl !== "string" || !streamUrl.startsWith("http")) {
    return streamUrl;
  }

  if (!song.stream) {
    song.stream = { playFromSource: true };
  }

  if (song.stream?.playFromSource) {
    song.stream.url = streamUrl;
  }

  song._streamUrlBackup = streamUrl;
  song._lastStreamUrlTime = Date.now();
  song._lastStreamRefreshAt = Date.now();
  song._lastStreamExtractor = extractorLabel;
  return streamUrl;
}

function formatSearchQuery(query) {
  if (typeof query !== "string") return JSON.stringify(query);
  const compactQuery = query.replace(/\s+/g, " ").trim();
  if (compactQuery.length <= 60) return JSON.stringify(compactQuery);
  return JSON.stringify(`${compactQuery.slice(0, 57)}...`);
}

function getSearchCandidateId(item) {
  return (
    item?.video_id ||
    item?.id ||
    item?.endpoint?.payload?.videoId ||
    item?.endpoint?.metadata?.videoId ||
    null
  );
}

class YoutubePlugin extends ExtractorPlugin {
  constructor(configs) {
    super();
    this.configs = configs ?? {};
    this.preferredItag = resolvePreferredItag(this.configs);
    this.yt = null;
  }

  async init(distube) {
    try {
      super.init(distube);
      const config = {
        retrieve_player: true,
        player_id: "9f4cc5e4",
      };
      if (this.configs.po_token) config.po_token = this.configs.po_token;
      if (this.configs.visitor_data)
        config.visitor_data = this.configs.visitor_data;

      // Handle Cookies
      const cookiePath =
        this.configs.youtube_cookies_path ||
        this.configs.youtubeCookiesPath ||
        process.env.YOUTUBE_COOKIES_PATH;
      const rawCookie =
        this.configs.youtube_cookie ||
        this.configs.youtubeCookie ||
        process.env.YOUTUBE_COOKIE;

      if (cookiePath && fs.existsSync(cookiePath)) {
        try {
          config.cookie = fs.readFileSync(cookiePath, "utf-8");
          this.cookiePath = cookiePath;
          logger.info(`Loaded YouTube cookies from ${cookiePath}`, SEARCH_LOG_MODULE);
        } catch (err) {
          logger.error(`Failed to read YouTube cookies file: ${err.message}`, SEARCH_LOG_MODULE);
        }
      } else if (rawCookie) {
        config.cookie = rawCookie;
        logger.info("Using YouTube cookies from configuration", SEARCH_LOG_MODULE);
      }

      this.yt = await Innertube.create(config);
      return this.yt;
    } catch (error) {
      console.error("Failed to initialize Innertube:", error.message);
      throw new DisTubeError(
        `Innertube initialization failed: ${error.message}`,
      );
    }
  }

  validate(url) {
    const data = isYoutubeUrl(url);
    return data.isValid;
  }

  async _getBasicInfoWithFallback(videoId, attempts, contextLabel) {
    let lastError = null;

    for (const attempt of attempts) {
      try {
        const info = await this.yt.getBasicInfo(videoId, attempt.options);
        if (info?.basic_info?.id) {
          return { info, attemptLabel: attempt.label, lastError };
        }

        logger.debug(
          `${contextLabel} attempt ${attempt.label} returned no video metadata for ${videoId}.`,
          SEARCH_LOG_MODULE,
        );
      } catch (error) {
        lastError = error;
        logger.debug(
          `${contextLabel} attempt ${attempt.label} failed for ${videoId}: ${error.message}`,
          SEARCH_LOG_MODULE,
        );
      }
    }

    return { info: null, attemptLabel: null, lastError };
  }

  async _getBasicInfoForSearch(videoId) {
    return this._getBasicInfoWithFallback(
      videoId,
      SEARCH_HYDRATION_ATTEMPTS,
      "Search hydration",
    );
  }

  async _getBasicInfoForPlayback(videoId) {
    return this._getBasicInfoWithFallback(
      videoId,
      PLAYBACK_BASIC_INFO_ATTEMPTS,
      "Playback lookup",
    );
  }

  _getYtDlpFormatSelector() {
    return this.preferredItag ? `${this.preferredItag}/ba/ba*` : "ba/ba*";
  }

  _chooseAudioFormat(info, videoId, attemptLabel) {
    if (this.preferredItag) {
      try {
        const preferredFormat = info.chooseFormat({
          type: "audio",
          quality: "best",
          itag: this.preferredItag,
        });

        if (preferredFormat) {
          return preferredFormat;
        }
      } catch (error) {
        logger.debug(
          `Preferred itag ${this.preferredItag} was unavailable for ${videoId} during ${attemptLabel}; falling back to best audio.`,
          SEARCH_LOG_MODULE,
        );
      }
    }

    return info.chooseFormat({ type: "audio", quality: "best" });
  }

  async getStreamURL(song) {
    if (!song.url) throw new DisTubeError("ERROR WITH SONG URL");
    const check = isYoutubeUrl(song.url);
    const videoId = check.videoId;
    if (!videoId) throw new DisTubeError("Could not extract video ID");

    try {
      const ytDlpOptions = {
        dumpSingleJson: true,
        noWarnings: true,
        preferFreeFormats: true,
        skipDownload: true,
        simulate: true,
        format: this._getYtDlpFormatSelector(),
      };
      if (this.cookiePath) ytDlpOptions.cookies = this.cookiePath;

      const info = await ytDlpJson(song.url, ytDlpOptions);

      if (typeof info?.url === "string" && info.url.startsWith("http")) {
        logger.debug(
          `Resolved stream URL for ${videoId} via yt-dlp format ${info.format_id ?? "unknown"}.`,
          SEARCH_LOG_MODULE,
        );
        return cacheResolvedStreamUrl(song, info.url, "yt-dlp");
      }
    } catch (error) {
      logger.warn(
        `yt-dlp stream resolution failed for ${videoId}; falling back to youtubei.js stream extraction.`,
        SEARCH_LOG_MODULE,
        error,
      );
    }

    let lastError = null;

    for (const attempt of STREAMING_ATTEMPTS) {
      try {
        const info = await this.yt.getBasicInfo(videoId, attempt.options);
        const format = this._chooseAudioFormat(info, videoId, attempt.label);

        if (!format) {
          logger.debug(
            `Streaming attempt ${attempt.label} found no audio format for ${videoId}.`,
            SEARCH_LOG_MODULE,
          );
          continue;
        }

        const streamUrl = await format.decipher(this.yt.session.player);
        if (typeof streamUrl === "string" && streamUrl.startsWith("http")) {
          logger.debug(
            `Resolved stream URL for ${videoId} via ${attempt.label} using itag ${format.itag}.`,
            SEARCH_LOG_MODULE,
          );
          return cacheResolvedStreamUrl(
            song,
            streamUrl,
            `youtubei.js:${attempt.label}`,
          );
        }

        logger.debug(
          `Streaming attempt ${attempt.label} returned a non-playable URL for ${videoId}.`,
          SEARCH_LOG_MODULE,
        );
      } catch (error) {
        lastError = error;
        logger.debug(
          `Streaming attempt ${attempt.label} failed for ${videoId}: ${error.message}`,
          SEARCH_LOG_MODULE,
        );
      }
    }

    if (lastError) {
      logger.warn(
        `[youtubei.js] Stream resolution failed for ${videoId} after all playback attempts.`,
        SEARCH_LOG_MODULE,
        lastError,
      );
    }

    throw lastError || new DisTubeError("No suitable audio format found");
  }

  /**
   * Refresh stream URL if it's about to expire (cached URLs have ~5-15 min lifetime)
   * @param {Song} song - The song to refresh the URL for
   * @returns {string|null} - New URL or null if refresh failed
   */
  async refreshStreamURL(song) {
    if (!song || !song.url) return null;

    try {
      const check = isYoutubeUrl(song.url);
      const videoId = check.videoId;
      if (!videoId) return null;

      // Try yt-dlp first as it's usually more reliable
      try {
        const ytDlpOptions = {
          dumpSingleJson: true,
          noWarnings: true,
          preferFreeFormats: true,
          skipDownload: true,
          simulate: true,
          format: this._getYtDlpFormatSelector(),
        };
        if (this.cookiePath) ytDlpOptions.cookies = this.cookiePath;

        const info = await ytDlpJson(song.url, ytDlpOptions);

        if (typeof info?.url === "string" && info.url.startsWith("http")) {
          logger.debug(
            `[Stream Refresh] Successfully refreshed URL for ${videoId} via yt-dlp`,
            SEARCH_LOG_MODULE,
          );
          return cacheResolvedStreamUrl(song, info.url, "yt-dlp");
        }
      } catch (error) {
        logger.debug(
          `[Stream Refresh] yt-dlp refresh failed for ${videoId}: ${error.message}`,
          SEARCH_LOG_MODULE,
        );
      }

      // Fallback to youtubei.js
      for (const attempt of STREAMING_ATTEMPTS) {
        try {
          const info = await this.yt.getBasicInfo(videoId, attempt.options);
          const format = this._chooseAudioFormat(info, videoId, attempt.label);

          if (!format) continue;

          const streamUrl = await format.decipher(this.yt.session.player);
          if (typeof streamUrl === "string" && streamUrl.startsWith("http")) {
            logger.debug(
              `[Stream Refresh] Successfully refreshed URL for ${videoId} via ${attempt.label}`,
              SEARCH_LOG_MODULE,
            );
            return cacheResolvedStreamUrl(
              song,
              streamUrl,
              `youtubei.js:${attempt.label}`,
            );
          }
        } catch (error) {
          logger.debug(
            `[Stream Refresh] Attempt ${attempt.label} failed for ${videoId}: ${error.message}`,
            SEARCH_LOG_MODULE,
          );
          if (attempt.label === STREAMING_ATTEMPTS.at(-1)?.label) {
            logger.warn(
              `[youtubei.js] Stream refresh failed for ${videoId} during ${attempt.label}.`,
              SEARCH_LOG_MODULE,
              error,
            );
          }
        }
      }
    } catch (error) {
      logger.error(
        `[Stream Refresh] Critical error refreshing stream URL: ${error.message}`,
        SEARCH_LOG_MODULE,
      );
    }

    return null;
  }

  async searchSong(query, options) {
    const normalizedQuery = typeof query === "string" ? query.trim() : "";
    const logQuery = formatSearchQuery(normalizedQuery || query);

    if (!normalizedQuery) {
      logger.warn(
        `Ignoring empty text search query: ${logQuery}`,
        SEARCH_LOG_MODULE,
      );
      return null;
    }

    let result;

    try {
      result = await this.yt.search(normalizedQuery, { type: "video" });
    } catch (error) {
      logger.warn(
        `youtubei.js search failed for ${logQuery}.`,
        SEARCH_LOG_MODULE,
        error,
      );
      return null;
    }

    const rawResults = Array.isArray(result?.results) ? result.results : [];
    const candidates = rawResults
      .map((item, index) => ({
        item,
        index,
        videoId: getSearchCandidateId(item),
      }))
      .filter((candidate) => candidate.videoId);

    if (!candidates.length) {
      logger.warn(
        `Search returned no playable video candidates for ${logQuery} (raw results: ${rawResults.length}).`,
        SEARCH_LOG_MODULE,
      );
      return null;
    }

    const candidatesToTry = candidates.slice(0, MAX_SEARCH_CANDIDATES);
    logger.debug(
      `Search returned ${candidates.length} candidate(s) for ${logQuery}; trying ${candidatesToTry.length}.`,
      SEARCH_LOG_MODULE,
    );

    let lastHydrationError = null;

    for (const candidate of candidatesToTry) {
      const { info, attemptLabel, lastError } =
        await this._getBasicInfoForSearch(candidate.videoId);

      if (info?.basic_info?.id) {
        logger.debug(
          `Resolved ${logQuery} with candidate ${candidate.videoId} via ${attemptLabel}.`,
          SEARCH_LOG_MODULE,
        );
        return new YoutubeSong(this, info, options);
      }

      lastHydrationError = lastError || lastHydrationError;
      logger.debug(
        `Candidate ${candidate.videoId} did not yield playable metadata for ${logQuery}.`,
        SEARCH_LOG_MODULE,
      );
    }

    const exhaustionMessage =
      candidates.length > candidatesToTry.length
        ? `Search exhausted ${candidatesToTry.length}/${candidates.length} candidates for ${logQuery}.`
        : `Search could not hydrate any of ${candidatesToTry.length} candidates for ${logQuery}.`;

    logger.warn(exhaustionMessage, SEARCH_LOG_MODULE, lastHydrationError);
    return null;
  }

  async resolve(url, options) {
    const validated = isYoutubeUrl(url);
    if (!validated.videoId) throw new DisTubeError("CANNOT_RESOLVE_SONG");
    if (validated.isPlaylist) {
      const pl = await this.yt.getPlaylist(validated.playlistId);
      const promises = pl.items
        .filter((i) => i.id !== undefined)
        .map(async (i) => {
          const { info, lastError } = await this._getBasicInfoForPlayback(i.id);
          if (!info?.basic_info?.id) throw lastError;
          return info;
        });
      const songs = await Promise.all(promises);
      return new YoutubePlaylist(
        this,
        {
          id: pl.endpoint.payload.playlistId,
          name: pl.info.title,
          url: `https://www.youtube.com/playlist?list=${pl.endpoint.payload.playlistId}`,
          thumbnail: pl.info.thumbnails.sort((a, b) => b.width - a.width)[0]
            .url,
          songs,
        },
        options,
      );
    } else {
      const { info, lastError } = await this._getBasicInfoForPlayback(
        validated.videoId,
      );
      if (!info?.basic_info?.id) throw lastError;
      return new YoutubeSong(this, info, options);
    }
  }

  async getRelatedSongs() {
    throw new DisTubeError("NO_RELATED_SONGS");
  }
}

class YoutubeSong extends Song {
  constructor(plugin, info, options) {
    super(
      {
        plugin,
        source: "youtube",
        playFromSource: true,
        id: info.basic_info.id,
        url: `https://www.youtube.com/watch?v=${info.basic_info.id}`,
        name: info.basic_info.title,
        thumbnail: info.basic_info.thumbnail.sort(
          (a, b) => b.width - a.width,
        )[0].url,
        duration: info.basic_info.duration,
        isLive: info.basic_info.is_live,
        ageRestricted: false,
        views: info.basic_info.view_count,
        likes: info.basic_info.like_count,
        uploader: {
          name: info.basic_info.author,
          url: `https://www.youtube.com/channel/${info.basic_info.channel_id}`,
        },
      },
      options,
    );
  }
}

class YoutubePlaylist extends Playlist {
  constructor(plugin, info, options) {
    const songs = info.songs.map(
      (s) =>
        new Song({
          plugin,
          source: "youtube",
          playFromSource: true,
          id: s.basic_info.id,
          url: `https://www.youtube.com/watch?v=${s.basic_info.id}`,
          name: s.basic_info.title,
          thumbnail: s.basic_info.thumbnail.sort((a, b) => b.width - a.width)[0]
            .url,
          duration: s.basic_info.duration,
          isLive: s.basic_info.is_live,
          ageRestricted: false,
          views: s.basic_info.view_count,
          likes: s.basic_info.like_count,
          uploader: {
            name: s.basic_info.author,
            url: `https://www.youtube.com/channel/${s.basic_info.channel_id}`,
          },
        }),
    );
    super(
      {
        source: "youtube",
        id: info.id,
        name: info.name,
        url: info.url,
        thumbnail: info.thumbnail,
        songs,
      },
      options,
    );
  }
}

export default YoutubePlugin;
