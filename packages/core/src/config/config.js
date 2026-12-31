/** Defaults. Settings stored in the database replace some of them at start-up. */

import "../security/environment.js";
import { EMOJI_DIR, resolveFromRoot } from "../paths.js";

const MINUTE = 60_000;

function envNumber(name, fallback, { min = 0 } = {}) {
  const value = Number(process.env[name]);
  return process.env[name] && Number.isFinite(value) && value >= min ? value : fallback;
}

function envList(name) {
  return (process.env[name] ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

function envChoice(name, choices, fallback) {
  const value = process.env[name]?.trim().toLowerCase();
  return choices.includes(value) ? value : fallback;
}

export class Config {
  static MONITORING = {
    SUBSCRIPTION_CHECK_INTERVAL: 5 * MINUTE,
    SUBCONTROLLER_HEALTH_INTERVAL: MINUTE / 2,
  };

  static LOGGING = {
    LEVEL: envChoice("LOG_LEVEL", ["debug", "info", "warn", "error"], "info"),
    COLORS: process.env.NO_COLOR === undefined,
    TIMESTAMP: true,
    /** Logs every SQL statement at debug level. */
    SQL_VERBOSE: process.env.SQL_VERBOSE === "true",
  };

  static DISCORD = {
    /**
     * Overflow menus and collapsible parts, which Discord added in December 2026. Off, the same
     * messages use buttons and plain text.
     */
    NEW_COMPONENTS: process.env.DISCORD_NEW_COMPONENTS !== "false",
    /**
     * What the controller shows as its status. Placeholders: {botCount}, {onlineBots},
     * {offlineBots}, {serverCount}, {userCount}, {activeSubs}, {expiringSubs}, {expiredSubs},
     * {totalSubs}, {uptime}, {memory}.
     */
    PRESENCE: {
      STATUS: "online",
      // Discord closes the connection of a client that sends more than 5 in 20 seconds.
      INTERVAL: 30_000,
      ACTIVITIES: [
        { name: "{onlineBots}/{botCount} bots online", type: "WATCHING", status: "online" },
        {
          name: "{serverCount} servers | {userCount} members",
          type: "LISTENING",
          status: "online",
        },
        { name: "{activeSubs} active subscriptions", type: "WATCHING", status: "online" },
        { name: "/help | up {uptime}", type: "PLAYING", status: "online" },
      ],
    },
  };

  static PERMISSIONS = {
    /** Discord user IDs with full access. The stored setting `system.owner_ids` adds to these. */
    OWNER_IDS: envList("OWNER_IDS"),
  };

  static FEATURES = {
    AUTO_RESTART_FAILED_BOTS: true,
    SEND_EXPIRY_WARNINGS: true,
    /** Days before the end on which the owner is told, each once. */
    EXPIRY_WARNING_DAYS: [7, 3, 1],
    /** Only allow Islamic content in all music bots. Needs an API key for the classifier. */
    RAMADAN_MODE_ENABLED: false,
  };

  static EMOJIS = {
    DIRECTORY: EMOJI_DIR,
  };

  static YOUTUBE = {
    /** A cookies.txt in Netscape format, for videos that need an account. */
    COOKIES_PATH: resolveFromRoot(process.env.YOUTUBE_COOKIES_PATH),
    /** For example 251 for Opus at 160 kbps. */
    PREFERRED_ITAG: process.env.YOUTUBE_PREFERRED_ITAG || process.env.YT_PREFERRED_ITAG || null,
  };

  static STARTUP = {
    /** "parallel" is fastest, "sequential" needs the least memory, "batched" is between them. */
    MODE: envChoice("STARTUP_MODE", ["parallel", "sequential", "batched"], "batched"),
    SEQUENTIAL_DELAY: envNumber("STARTUP_SEQUENTIAL_DELAY", 2_000),
    BATCH_SIZE: envNumber("STARTUP_BATCH_SIZE", 5, { min: 1 }),
    BATCH_DELAY: envNumber("STARTUP_BATCH_DELAY", 1_000),
    WAIT_FOR_READY: true,
    READY_TIMEOUT: envNumber("STARTUP_READY_TIMEOUT", 30_000, { min: 1_000 }),
    LOG_MEMORY: process.env.STARTUP_LOG_MEMORY !== "false",
  };
}

export default Config;
