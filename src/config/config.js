/**
 * Configuration Management
 * Centralized configuration for the Main Controller
 */

import { Colors } from "discord.js";

export class Config {
  static MONITORING = {
    SUBSCRIPTION_CHECK_INTERVAL: 60 * 60 * 1000, // 1 hour
    SUBCONTROLLER_HEALTH_INTERVAL: 30 * 1000, // 30 seconds
    HEARTBEAT_TIMEOUT: 60 * 1000, // 1 minute
  };

  static DATABASE = {
    DRIVER: "sqlite",
    FILE: "./database/sqlite/main.db",
  };

  static LOGGING = {
    LEVEL: "info", // 'debug', 'info', 'warn', 'error'
    COLORS: true,
    TIMESTAMP: true,
    SQL_VERBOSE: false, // When true, logs raw SQL statements via logger.debug
  };

  static DISCORD = {
    /**
     * Presence Configuration
     *
     * Available Placeholders:
     * {botCount}      - Total number of music bots managed
     * {onlineBots}    - Number of bots currently online
     * {offlineBots}   - Number of bots currently offline
     * {serverCount}   - Number of servers the controller is in
     * {userCount}     - Total members across all joined servers
     * {activeSubs}    - Number of currently active subscriptions
     * {expiringSubs}  - Number of subscriptions expiring within 7 days
     * {expiredSubs}   - Number of expired subscriptions
     * {totalSubs}     - Total count of all subscriptions
     * {uptime}        - System uptime (e.g. 1d 4h 20m)
     * {memory}        - System memory usage (e.g. 128MB)
     */
    PRESENCE: {
      STATUS: "dnd",
      INTERVAL: 2 * 1000,
      ACTIVITIES: [
        {
          name: "{botCount} Bots | {onlineBots} Online 🎵",
          type: "WATCHING",
          status: "dnd",
        },
        {
          name: "{serverCount} Servers | {userCount} Users 🚀",
          type: "LISTENING",
          status: "online",
        },
        {
          name: "Uptime: {uptime} | RAM: {memory} ⚡",
          type: "PLAYING",
          status: "idle",
        },
        {
          name: "{activeSubs} Active | {expiringSubs} Expiring 💎",
          type: "WATCHING",
          status: "dnd",
        },
      ],
    },
    EMBED_COLORS: {
      SUCCESS: Colors.Aqua,
      ERROR: Colors.Red,
      WARNING: Colors.Yellow,
      INFO: Colors.Aqua,
      DEFAULT: Colors.Aqua,
    },
  };

  static PERMISSIONS = {
    OWNER_IDS: [
      "1243122562553090071",
      // "581617415444627477",
      // "259562436330258433",
      "670415544222089277",
    ], // Will be loaded from database
  };

  static FEATURES = {
    AUTO_RESTART_FAILED_BOTS: true,
    SEND_EXPIRY_WARNINGS: true,
    WARNING_DAYS_BEFORE_EXPIRY: 7,
    /** When true, all music bots only allow Islamic content (Quran, nasheeds, lectures). Requires DEEPSEEK_API_KEY. Fallback when DB config not used. */
    RAMADAN_MODE_ENABLED: true,
  };

  static EMOJIS = {
    DIRECTORY: "./src/Assets/emojis",
  };

  static YOUTUBE = {
    /** Path to a cookies.txt file for YouTube authentication (Netscape format) */
    COOKIES_PATH: process.env.YOUTUBE_COOKIES_PATH || null,
    /** Preferred ITAG for stream quality (e.g., 251 for Opus 160kbps) */
    PREFERRED_ITAG: process.env.YOUTUBE_PREFERRED_ITAG || null,
  };

  static STARTUP = {
    // Stagger bot logins to reduce memory spike
    // 'parallel' - Start all bots at once (fastest, highest memory spike)
    // 'sequential' - Start bots one at a time (slowest, lowest memory spike)
    // 'batched' - Start bots in groups (balanced approach)
    // MODE: process.env.STARTUP_MODE || "parallel", // 'parallel', 'sequential', 'batched'
    MODE: "parallel",

    // Delay between bot logins in sequential mode (milliseconds)
    SEQUENTIAL_DELAY: parseInt(process.env.STARTUP_SEQUENTIAL_DELAY || "10000"),

    // Number of bots to start in parallel when using batched mode
    BATCH_SIZE: parseInt(process.env.STARTUP_BATCH_SIZE || "2"),

    // Delay between batches in batched mode (milliseconds)
    BATCH_DELAY: parseInt(process.env.STARTUP_BATCH_DELAY || "3000"),

    // Whether to wait for bots to be fully ready before starting next
    // WAIT_FOR_READY: process.env.STARTUP_WAIT_FOR_READY !== "false",
    WAIT_FOR_READY: true,

    // Maximum time to wait for a bot to become ready (milliseconds)
    READY_TIMEOUT: parseInt(process.env.STARTUP_READY_TIMEOUT || "10000"),

    // Enable memory usage logging during startup
    // LOG_MEMORY: process.env.STARTUP_LOG_MEMORY === "true",
    LOG_MEMORY: true,
  };
}

export default Config;
