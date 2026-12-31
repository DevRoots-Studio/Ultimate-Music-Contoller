import db from "../SQLiteService.js";
import logger from "../../utils/logger.js";

/** Named values as text. */
export class SystemSettingsRepository {
  getString(key, fallback = null) {
    return (
      db.get("SELECT value_text AS value FROM system_settings WHERE key = ?", [key])?.value ??
      fallback
    );
  }

  setString(key, value) {
    db.run(
      `INSERT INTO system_settings (key, value_text, updated_at)
       VALUES (?, ?, datetime('now'))
       ON CONFLICT (key) DO UPDATE SET
         value_text = excluded.value_text,
         updated_at = excluded.updated_at`,
      [key, value],
    );
  }

  getBoolean(key, fallback = false) {
    const value = this.getString(key);
    return value === null ? fallback : value === "true";
  }

  setBoolean(key, value) {
    this.setString(key, value ? "true" : "false");
  }

  getJson(key, fallback = null) {
    const value = this.getString(key);
    if (!value) return fallback;
    try {
      return JSON.parse(value);
    } catch {
      logger.warn(`The setting ${key} isn't valid JSON and is ignored`, "Settings");
      return fallback;
    }
  }

  setJson(key, value) {
    this.setString(key, JSON.stringify(value));
  }

  getStringArray(key) {
    const value = this.getJson(key);
    return Array.isArray(value) ? value.map(String) : [];
  }

  setStringArray(key, value) {
    this.setJson(key, value);
  }
}

export default SystemSettingsRepository;
