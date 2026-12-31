import SQLiteService from "../SQLiteService.js";
import logger from "../../utils/logger.js";

export class SystemSettingsRepository {
  bootstrapFromLegacy(defaults = {}) {
    if (!SQLiteService.initialized) {
      return;
    }

    this._ensureSetting(
      "system.owner_ids",
      this._serializeArray(defaults.ownerIds || []),
    );
    this._ensureSetting(
      "ui.embed_color",
      defaults.embedColor || "#2b2d31",
    );

    const ramadanSetting =
      this.getString("feature.ramadan_mode_enabled") ??
      (defaults.ramadanModeEnabled ? "true" : "false");
    this._ensureSetting("feature.ramadan_mode_enabled", ramadanSetting);
  }

  getString(key, fallback = null) {
    if (!SQLiteService.initialized) {
      return fallback;
    }

    const row = SQLiteService.get(
      "SELECT value_text FROM system_settings WHERE key = ?",
      [key],
    );

    return row ? row.value_text : fallback;
  }

  setString(key, value) {
    if (!SQLiteService.initialized) {
      return;
    }

    SQLiteService.run(
      `INSERT INTO system_settings (key, value_text, updated_at)
       VALUES (?, ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET
         value_text = excluded.value_text,
         updated_at = excluded.updated_at`,
      [key, value],
    );
  }

  getBoolean(key, fallback = false) {
    const raw = this.getString(key);
    if (raw == null) {
      return fallback;
    }

    return raw === "true";
  }

  setBoolean(key, value) {
    this.setString(key, value ? "true" : "false");
  }

  getJson(key, fallback = null) {
    const raw = this.getString(key);
    if (!raw) {
      return fallback;
    }

    try {
      return JSON.parse(raw);
    } catch (error) {
      logger.warn(
        `Failed to parse JSON system setting '${key}'`,
        "SystemSettingsRepository",
      );
      return fallback;
    }
  }

  setJson(key, value) {
    this.setString(key, JSON.stringify(value));
  }

  getStringArray(key, fallback = []) {
    const parsed = this.getJson(key, null);
    return Array.isArray(parsed) ? parsed : fallback;
  }

  setStringArray(key, value) {
    this.setJson(key, Array.isArray(value) ? value : []);
  }

  _ensureSetting(key, value) {
    if (this.getString(key) == null && value != null) {
      this.setString(key, value);
    }
  }

  _serializeArray(value) {
    return JSON.stringify(Array.isArray(value) ? value : []);
  }
}

export default SystemSettingsRepository;
