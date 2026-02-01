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
