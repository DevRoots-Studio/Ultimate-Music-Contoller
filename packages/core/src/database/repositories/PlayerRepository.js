import db from "../SQLiteService.js";

const MAX_FAVORITES = 200;
const HISTORY_DAYS = 90;

const DEFAULT_SETTINGS = Object.freeze({
  volume: 80,
  autoplay: false,
  announce: true,
  djRoleId: null,
  locale: null,
});

const SETTING_COLUMNS = {
  volume: "volume",
  autoplay: "autoplay",
  announce: "announce",
  djRoleId: "dj_role_id",
  locale: "locale",
};

/** What the music bots remember between songs and between restarts. */
export class PlayerRepository {
  getSettings(botId, guildId) {
    const row = db.get(
      `SELECT volume, autoplay, announce, dj_role_id AS djRoleId, locale
       FROM player_settings WHERE bot_id = ? AND guild_id = ?`,
      [botId, guildId],
    );
    return row
      ? { ...row, autoplay: row.autoplay === 1, announce: row.announce === 1 }
      : { ...DEFAULT_SETTINGS };
  }

  updateSettings(botId, guildId, changes) {
    const entries = Object.entries(changes).filter(([key]) => key in SETTING_COLUMNS);
    db.transaction(() => {
      db.run(
        `INSERT INTO player_settings (bot_id, guild_id, updated_at) VALUES (?, ?, datetime('now'))
         ON CONFLICT (bot_id, guild_id) DO UPDATE SET updated_at = excluded.updated_at`,
        [botId, guildId],
      );
      for (const [key, value] of entries) {
        db.run(
          `UPDATE player_settings SET ${SETTING_COLUMNS[key]} = ? WHERE bot_id = ? AND guild_id = ?`,
          [typeof value === "boolean" ? Number(value) : value, botId, guildId],
        );
      }
    });
    return this.getSettings(botId, guildId);
  }

  listFavorites(userId) {
    return db.all(
      `SELECT url, title, duration, added_at AS addedAt FROM favorites
       WHERE user_id = ? ORDER BY added_at DESC, title`,
      [userId],
    );
  }

  isFavorite(userId, url) {
    return Boolean(db.get("SELECT 1 FROM favorites WHERE user_id = ? AND url = ?", [userId, url]));
  }

  /** Saves a song, or removes it when it was saved. @returns {"added" | "removed" | "full"} */
  toggleFavorite(userId, { url, title, duration = 0 }) {
    return db.transaction(() => {
      if (this.removeFavorite(userId, url)) return "removed";
      const { count } = db.get("SELECT COUNT(*) AS count FROM favorites WHERE user_id = ?", [
        userId,
      ]);
      if (count >= MAX_FAVORITES) return "full";
      db.run(
        "INSERT INTO favorites (user_id, url, title, duration, added_at) VALUES (?, ?, ?, ?, datetime('now'))",
        [userId, url, title, Math.round(duration) || 0],
      );
      return "added";
    });
  }

  removeFavorite(userId, url) {
    return db.run("DELETE FROM favorites WHERE user_id = ? AND url = ?", [userId, url]).changes > 0;
  }

  recordPlay({ botId, guildId, userId = null, url, title, duration = 0 }) {
    db.run(
      `INSERT INTO play_history (bot_id, guild_id, user_id, url, title, duration, played_at)
       VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`,
      [botId, guildId, userId, url, title, Math.round(duration) || 0],
    );
  }

  listHistory(guildId, limit = 25) {
    return db.all(
      `SELECT url, title, duration, user_id AS userId, played_at AS playedAt
       FROM play_history WHERE guild_id = ? ORDER BY id DESC LIMIT ?`,
      [guildId, limit],
    );
  }

  topTracks({ guildId = null, days = 30, limit = 10 } = {}) {
    return db.all(
      `SELECT url, MAX(title) AS title, COUNT(*) AS plays
       FROM play_history
       WHERE played_at > datetime('now', ? || ' days') AND (? IS NULL OR guild_id = ?)
       GROUP BY url ORDER BY plays DESC, title LIMIT ?`,
      [`-${Number(days)}`, guildId, guildId, limit],
    );
  }

  playsPerDay(days = 14) {
    return db.all(
      `SELECT date(played_at) AS day, COUNT(*) AS plays FROM play_history
       WHERE played_at > datetime('now', ? || ' days') GROUP BY day ORDER BY day`,
      [`-${Number(days)}`],
    );
  }

  pruneHistory() {
    return db.run("DELETE FROM play_history WHERE played_at < datetime('now', ? || ' days')", [
      `-${HISTORY_DAYS}`,
    ]).changes;
  }

  saveSession({ botId, guildId, voiceChannelId, textChannelId = null, state }) {
    db.run(
      `INSERT INTO player_sessions (bot_id, guild_id, voice_channel_id, text_channel_id, state_json, updated_at)
       VALUES (?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT (bot_id, guild_id) DO UPDATE SET
         voice_channel_id = excluded.voice_channel_id,
         text_channel_id = excluded.text_channel_id,
         state_json = excluded.state_json,
         updated_at = excluded.updated_at`,
      [botId, guildId, voiceChannelId, textChannelId, JSON.stringify(state)],
    );
  }

  /** Reads and removes a bot's sessions, so that one that can't be continued isn't tried forever. */
  takeSessions(botId, maxAgeHours = 12) {
    return db.transaction(() => {
      const rows = db.all(
        `SELECT guild_id AS guildId, voice_channel_id AS voiceChannelId, text_channel_id AS textChannelId,
                state_json AS stateJson
         FROM player_sessions WHERE bot_id = ? AND updated_at > datetime('now', ? || ' hours')`,
        [botId, `-${Number(maxAgeHours)}`],
      );
      db.run("DELETE FROM player_sessions WHERE bot_id = ?", [botId]);
      return rows.map(({ stateJson, ...row }) => ({ ...row, state: JSON.parse(stateJson) }));
    });
  }

  deleteSession(botId, guildId) {
    db.run("DELETE FROM player_sessions WHERE bot_id = ? AND guild_id = ?", [botId, guildId]);
  }
}

export default PlayerRepository;
