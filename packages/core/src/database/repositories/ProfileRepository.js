import db from "../SQLiteService.js";
import { notFound } from "../../utils/errors.js";
import BotRepository from "./BotRepository.js";

/** Profile field → column. */
const COLUMNS = {
  name: "display_name",
  avatarUrl: "avatar_url",
  bannerUrl: "banner_url",
  statusText: "status_text",
  activityType: "activity_type",
  activity: "activity_text",
  permChannelId: "permanent_voice_channel_id",
  controlPanelImageUrl: "control_panel_image_url",
};

export const PROFILE_FIELDS = Object.freeze(Object.keys(COLUMNS));

const SELECT = `SELECT
  b.discord_client_id AS botId,
  ${Object.entries(COLUMNS)
    .map(([field, column]) => `p.${column} AS ${field}`)
    .join(",\n  ")},
  p.created_at AS createdAt,
  p.updated_at AS updatedAt
FROM bot_profiles p
JOIN bots b ON b.id = p.bot_id`;

export class ProfileRepository {
  constructor() {
    this.botRepository = new BotRepository();
  }

  getByBotId(botId) {
    return db.get(`${SELECT} WHERE b.discord_client_id = ? OR b.id = ?`, [botId, botId]);
  }

  /** Changes only the given fields; null clears one. */
  patch(botId, fields) {
    const id = this.botRepository.find(botId)?.recordId;
    if (!id) throw notFound(`Bot ${botId} not found.`);
    const entries = Object.entries(fields).filter(([field]) => field in COLUMNS);
    return db.transaction(() => {
      db.run(
        `INSERT INTO bot_profiles (bot_id, created_at, updated_at)
         VALUES (?, datetime('now'), datetime('now'))
         ON CONFLICT (bot_id) DO UPDATE SET updated_at = excluded.updated_at`,
        [id],
      );
      if (entries.length > 0) {
        db.run(
          `UPDATE bot_profiles
           SET ${entries.map(([field]) => `${COLUMNS[field]} = ?`).join(", ")}
           WHERE bot_id = ?`,
          [...entries.map(([, value]) => value ?? null), id],
        );
      }
      return this.getByBotId(id);
    });
  }
}

export default ProfileRepository;
