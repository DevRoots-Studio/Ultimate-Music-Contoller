import SQLiteService from "../SQLiteService.js";
import BotRepository from "./BotRepository.js";

export class ProfileRepository {
  constructor() {
    this.botRepository = new BotRepository();
  }

  getByBotId(botId) {
    if (!SQLiteService.initialized) {
      return null;
    }

    const profile = this.botRepository.isV2Schema()
      ? SQLiteService.get(
          `SELECT
            b.discord_client_id AS bot_id,
            p.display_name AS name,
            p.avatar_url,
            p.banner_url,
            p.status_text,
            p.activity_text AS activity,
            p.permanent_voice_channel_id AS perm_channel_id,
            NULL AS temp_channel_id,
            p.control_panel_image_url,
            p.created_at,
            p.updated_at
           FROM bot_profiles p
           JOIN bots b ON b.id = p.bot_id
           WHERE b.id = ?
              OR b.discord_client_id = ?`,
          [botId, botId],
        )
      : SQLiteService.get(
          `SELECT
            bot_id,
            name,
            avatar_url,
            banner_url,
            status_text,
            activity,
            perm_channel_id,
            temp_channel_id,
            control_panel_image_url,
            created_at,
            updated_at
           FROM bot_profiles
           WHERE bot_id = ?`,
          [botId],
        );

    return profile ? this._mapRow(profile) : null;
  }

  upsert(profile) {
    if (!SQLiteService.initialized) {
      return;
    }

    if (!this.botRepository.isV2Schema()) {
      SQLiteService.run(
        `INSERT INTO bot_profiles (
          bot_id,
          name,
          avatar_url,
          banner_url,
          status_text,
          activity,
          perm_channel_id,
          temp_channel_id,
          control_panel_image_url,
          updated_at,
          created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(bot_id) DO UPDATE SET
          name = excluded.name,
          avatar_url = excluded.avatar_url,
          banner_url = excluded.banner_url,
          status_text = excluded.status_text,
          activity = excluded.activity,
          perm_channel_id = excluded.perm_channel_id,
          temp_channel_id = excluded.temp_channel_id,
          control_panel_image_url = excluded.control_panel_image_url,
          updated_at = excluded.updated_at`,
        [
          profile.botId,
          profile.name,
          profile.avatarUrl,
          profile.bannerUrl,
          profile.statusText,
          profile.activity,
          profile.permChannelId,
          profile.tempChannelId,
          profile.controlPanelImageUrl,
          profile.updatedAt,
          profile.createdAt,
        ],
      );
      return;
    }

    const stableBotId = this.botRepository.findStableIdByIdentity(profile.botId);
    if (!stableBotId) {
      throw new Error(`Bot record not found for profile update: ${profile.botId}`);
    }

    SQLiteService.run(
      `INSERT INTO bot_profiles (
         bot_id,
         display_name,
         avatar_url,
         banner_url,
         status_text,
         activity_type,
         activity_text,
         permanent_voice_channel_id,
         control_panel_image_url,
         updated_at,
         created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(bot_id) DO UPDATE SET
         display_name = excluded.display_name,
         avatar_url = excluded.avatar_url,
         banner_url = excluded.banner_url,
         status_text = excluded.status_text,
         activity_type = excluded.activity_type,
         activity_text = excluded.activity_text,
         permanent_voice_channel_id = excluded.permanent_voice_channel_id,
         control_panel_image_url = excluded.control_panel_image_url,
         updated_at = excluded.updated_at`,
      [
        stableBotId,
        profile.name,
        profile.avatarUrl,
        profile.bannerUrl,
        profile.statusText,
        profile.activity ? "CUSTOM" : null,
        profile.activity,
        profile.permChannelId,
        profile.controlPanelImageUrl,
        profile.updatedAt,
        profile.createdAt,
      ],
    );
  }

  deleteByBotId(botId) {
    if (!SQLiteService.initialized) {
      return;
    }

    if (!this.botRepository.isV2Schema()) {
      SQLiteService.run("DELETE FROM bot_profiles WHERE bot_id = ?", [botId]);
      return;
    }

    const stableBotId = this.botRepository.findStableIdByIdentity(botId);
    if (!stableBotId) {
      return;
    }

    SQLiteService.run("DELETE FROM bot_profiles WHERE bot_id = ?", [stableBotId]);
  }

  clearAllTempChannels() {
    if (!SQLiteService.initialized) {
      return { changes: 0 };
    }

    if (this.botRepository.isV2Schema()) {
      return { changes: 0 };
    }

    return SQLiteService.run(
      "UPDATE bot_profiles SET temp_channel_id = NULL WHERE temp_channel_id IS NOT NULL",
    );
  }

  _mapRow(profile) {
    return {
      botId: profile.bot_id,
      name: profile.name,
      avatarUrl: profile.avatar_url,
      bannerUrl: profile.banner_url,
      statusText: profile.status_text,
      activity: profile.activity,
      permChannelId: profile.perm_channel_id,
      tempChannelId: profile.temp_channel_id,
      controlPanelImageUrl: profile.control_panel_image_url,
      createdAt: profile.created_at,
      updatedAt: profile.updated_at,
    };
  }
}

export default ProfileRepository;
