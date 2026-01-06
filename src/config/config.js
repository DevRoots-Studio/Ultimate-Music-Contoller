/**
 * Configuration Management
 * Centralized configuration for the Main Controller
 */

export class Config {
  static MONITORING = {
    SUBSCRIPTION_CHECK_INTERVAL: 60 * 60 * 1000, // 1 hour
    SUBCONTROLLER_HEALTH_INTERVAL: 30 * 1000, // 30 seconds
    HEARTBEAT_TIMEOUT: 60 * 1000, // 1 minute
  };

  static DATABASE = {
    DRIVER: "json", // Can be changed to 'mongodb', 'postgresql' later
    BASE_PATH: "./src/database/data",
  };

  static LOGGING = {
    LEVEL: "info", // 'debug', 'info', 'warn', 'error'
    COLORS: true,
    TIMESTAMP: true,
  };

  static DISCORD = {
    PRESENCE: {
      STATUS: "online",
      ACTIVITY_TYPE: "WATCHING",
      ACTIVITY_NAME: "Music Bots 🎵",
    },
    EMBED_COLORS: {
      SUCCESS: "#57F287",
      ERROR: "#ED4245",
      WARNING: "#FEE75C",
      INFO: "#5865F2",
      DEFAULT: "#2b2d31",
    },
  };

  static PERMISSIONS = {
    OWNER_IDS: [], // Will be loaded from database
  };

  static FEATURES = {
    AUTO_RESTART_FAILED_BOTS: true,
    SEND_EXPIRY_WARNINGS: true,
    WARNING_DAYS_BEFORE_EXPIRY: 7,
  };
}

export default Config;
