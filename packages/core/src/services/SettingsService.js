import Config from "../config/config.js";
import SystemSettingsRepository from "../database/repositories/SystemSettingsRepository.js";
import { invalid } from "../utils/errors.js";
import { setAccent } from "../ui/kit.js";
import { isValidDiscordId } from "../utils/helpers.js";

export const LOCALES = ["en", "ar"];

const COLOR = /^#[0-9a-f]{6}$/i;

/** Settings that can change while the system runs. */
export class SettingsService {
  constructor(core) {
    this.core = core;
    this.store = new SystemSettingsRepository();
  }

  load() {
    Config.DISCORD.NEW_COMPONENTS = this.newComponents;
    setAccent(this.accentColor);
  }

  /** People with full access: the ones in the environment and the ones added here. */
  get ownerIds() {
    return [
      ...new Set([
        ...Config.PERMISSIONS.OWNER_IDS,
        ...this.store.getStringArray("system.owner_ids").map(String),
      ]),
    ];
  }

  /** The islamic-content-only mode of the music bots. */
  get ramadanMode() {
    return this.store.getBoolean(
      "feature.ramadan_mode_enabled",
      Config.FEATURES.RAMADAN_MODE_ENABLED,
    );
  }

  get newComponents() {
    return this.store.getBoolean(
      "feature.new_components",
      process.env.DISCORD_NEW_COMPONENTS !== "false",
    );
  }

  /** The language of music bots in servers that haven't chosen one. */
  get defaultLocale() {
    const value = this.store.getString("player.default_locale", "en");
    return LOCALES.includes(value) ? value : "en";
  }

  /** The colour of messages without a more specific meaning, or null for the brand colour. */
  get accentColor() {
    const value = this.store.getString("ui.accent_color");
    return COLOR.test(value ?? "") ? value.toLowerCase() : null;
  }

  all() {
    return {
      ownerIds: this.ownerIds,
      fixedOwnerIds: [...Config.PERMISSIONS.OWNER_IDS],
      ramadanMode: this.ramadanMode,
      contentGuardReady: this.core.contentGuard.isConfigured,
      newComponents: this.newComponents,
      defaultLocale: this.defaultLocale,
      accentColor: this.accentColor,
    };
  }

  /**
   * @param {{ ownerIds?: string[], ramadanMode?: boolean, newComponents?: boolean, defaultLocale?: string, accentColor?: string | null }} changes
   */
  update(changes, { by = null } = {}) {
    if (changes.ownerIds !== undefined) {
      // The ones from the environment aren't saved too, or they would stay after a change there.
      const ids = [...new Set(changes.ownerIds.map(String))].filter(
        (id) => !Config.PERMISSIONS.OWNER_IDS.includes(id),
      );
      const wrong = ids.find((id) => !isValidDiscordId(id));
      if (wrong) throw invalid(`"${wrong}" isn't a Discord user ID.`);
      if (ids.length + Config.PERMISSIONS.OWNER_IDS.length === 0) {
        throw invalid("The system needs at least one owner.");
      }
      this.store.setStringArray("system.owner_ids", ids);
    }
    if (changes.defaultLocale !== undefined) {
      if (!LOCALES.includes(changes.defaultLocale)) throw invalid("That language isn't available.");
      this.store.setString("player.default_locale", changes.defaultLocale);
    }
    if (changes.accentColor !== undefined) {
      if (changes.accentColor && !COLOR.test(changes.accentColor)) {
        throw invalid("Give the colour as six hexadecimal digits, for example #1AD688.");
      }
      this.store.setString("ui.accent_color", changes.accentColor ?? "");
    }
    if (changes.ramadanMode !== undefined) {
      if (changes.ramadanMode && !this.core.contentGuard.isConfigured) {
        throw invalid(
          "Ramadan mode needs RAMADAN_GUARD_API_KEY. Without it every song is refused.",
        );
      }
      this.store.setBoolean("feature.ramadan_mode_enabled", changes.ramadanMode);
    }
    if (changes.newComponents !== undefined) {
      this.store.setBoolean("feature.new_components", changes.newComponents);
    }
    this.load();
    this.core.audit.log({
      category: "high",
      action: "Settings changed",
      by,
      details: { changes },
    });
    return this.all();
  }
}
