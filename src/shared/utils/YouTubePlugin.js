import { ExtractorPlugin, Song, Playlist, DisTubeError } from "distube";
import { Innertube, Platform } from "youtubei.js";
import { isYoutubeUrl } from "./isYoutubeURL.js";

Platform.shim.eval = async (data, env) => {
  const properties = [];
  if (env.n) properties.push(`n: exportedVars.nFunction("${env.n}")`);
  if (env.sig) properties.push(`sig: exportedVars.sigFunction("${env.sig}")`);
  const code = `${data.output}\nreturn { ${properties.join(", ")} }`;
  return new Function(code)();
};

class YoutubePlugin extends ExtractorPlugin {
  constructor(configs) {
    super();
    this.configs = configs;
    this.yt = null;
  }

  async init(distube) {
    try {
      super.init(distube);
      const config = {
        retrieve_player: true,
        // Pin a known-working player ID to avoid "Failed to extract signature decipher" when YouTube rotates players.
        // If 403s return, get a new ID from: DevTools → Network → base.js URL path, or https://www.youtube.com/iframe_api
        player_id: this.configs.player_id || "0004de42",
      };
      if (this.configs.po_token) config.po_token = this.configs.po_token;
      if (this.configs.visitor_data)
        config.visitor_data = this.configs.visitor_data;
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

  async getStreamURL(song) {
    if (!song.url) throw new DisTubeError("ERROR WITH SONG URL");
    const check = isYoutubeUrl(song.url);
    const videoId = check.videoId;
    if (!videoId) throw new DisTubeError("Could not extract video ID");

    const info = await this.yt.getBasicInfo(videoId, {
      client: "WEB_EMBEDDED",
    });
    const format = info.chooseFormat({ itag: 251 });
    if (!format) throw new DisTubeError("No suitable audio format found");

    return this.yt.session.player.decipher(
      format.url,
      format.signature_cipher,
      format.cipher,
    );
  }

  async searchSong(query, options) {
    try {
      const result = await this.yt.search(query.trim(), { type: "video" });
      const candidates = (result.results || []).filter((r) => r.video_id);

      for (const item of candidates) {
        try {
          const info = await this.yt.getBasicInfo(item.video_id, {
            client: "WEB_EMBEDDED",
          });
          if (info?.basic_info?.id) {
            return new YoutubeSong(this, info, options);
          }
        } catch {
          // Skip this result and try the next
          continue;
        }
      }

      return null;
    } catch {
      // Search or API failed (e.g. non-Latin query, rate limit); return null so DisTube can try next plugin (e.g. yt-dlp)
      return null;
    }
  }

  async resolve(url, options) {
    const validated = isYoutubeUrl(url);
    if (!validated.videoId) throw new DisTubeError("CANNOT_RESOLVE_SONG");
    if (validated.isPlaylist) {
      const pl = await this.yt.getPlaylist(validated.playlistId);
      const promises = pl.items
        .filter((i) => i.id !== undefined)
        .map(async (i) =>
          this.yt.getBasicInfo(i.id, { client: "WEB_EMBEDDED" }),
        );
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
      const info = await this.yt.getBasicInfo(validated.videoId, {
        client: "WEB_EMBEDDED",
      });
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
