/**
 * Main Controller
 * Central orchestrator for the Music Controller system
 * Manages subscriptions and coordinates sub-controllers
 */

import { Client, GatewayIntentBits, ActivityType } from "discord.js";
import logger from "@umc/core/utils/logger.js";
import Config from "@umc/core/config/config.js";
import SubscriptionManager from "@umc/core/managers/SubscriptionManager.js";
import SubControllerManager from "@umc/player/fleet/SubControllerManager.js";
import LicenseManager from "@umc/core/managers/LicenseManager.js";
import BotProfileManager from "@umc/core/managers/BotProfileManager.js";
import TokenManager from "@umc/core/managers/TokenManager.js";
import AuditManager from "@umc/core/managers/AuditManager.js";
import SQLiteService from "@umc/core/database/SQLiteService.js";
import TokenStockService from "@umc/core/services/TokenStockService.js";
import NotificationService from "@umc/core/services/NotificationService.js";
import LicenseService from "@umc/core/services/LicenseService.js";
import SubscriptionService from "@umc/core/services/SubscriptionService.js";
import IntegrityService from "@umc/core/services/IntegrityService.js";
import ProfileService from "@umc/core/services/ProfileService.js";
import SubscriptionBotService from "@umc/core/services/SubscriptionBotService.js";
import AuthorizationService from "@umc/core/services/AuthorizationService.js";
import TokenLifecycleService from "@umc/core/services/TokenLifecycleService.js";
import BotControlService from "@umc/core/services/BotControlService.js";
import SystemControlService from "@umc/core/services/SystemControlService.js";
import HelpService from "@umc/core/services/HelpService.js";
import InviteService from "@umc/core/services/InviteService.js";
import EmojiService from "@umc/core/services/EmojiService.js";
import KeyringProvider from "@umc/core/security/KeyringProvider.js";
import SystemSettingsRepository from "@umc/core/database/repositories/SystemSettingsRepository.js";
import chalk from "chalk";
import {
  clearRegisteredMainController,
  getRegisteredApiApplication,
} from "@umc/core/runtime/ApplicationRuntime.js";

export class MainController {
  constructor() {
    this.client = null;
    this.isInitialized = false;
    this.isShuttingDown = false;
    this.config = Config;
    this.systemSettingsRepository = new SystemSettingsRepository();

    // Services
    this.sqliteService = SQLiteService;
    this.tokenStockService = null;
    this.notificationService = null;
    this.licenseService = null;
    this.subscriptionService = null;
    this.integrityService = null;
    this.profileService = null;
    this.subscriptionBotService = null;
    this.authorizationService = null;
    this.tokenLifecycleService = null;
    this.botControlService = null;
    this.systemControlService = null;
    this.helpService = null;
    this.inviteService = null;
    this.emojiService = null;

    // Managers
    this.subscriptionManager = null;
    this.subControllerManager = null;
    this.licenseManager = null;
    this.botProfileManager = null;
    this.tokenManager = null;
    this.auditManager = null;
    this.presenceInterval = null;

    // Services
    this.notificationService = null;
    this.shutdownHooks = new Set();

    // Bind shutdown handlers
    this._setupShutdownHandlers();
  }

  /**
   * Initialize the Main Controller
   */
  async initialize() {
    try {
      logger.custom("🚀", "Initializing Main Controller...", "MainController");

      // Initialize SQLite service (new)
      const dbName = process.env.SQLITE_DB_PATH
        ? (await import("path")).basename(process.env.SQLITE_DB_PATH)
        : process.env.SQLITE_DB_NAME || "main.db";
      await this.sqliteService.initialize(dbName);

      this.systemSettingsRepository.bootstrapFromLegacy({
        ownerIds: Config.PERMISSIONS.OWNER_IDS,
        embedColor: Config.DISCORD.EMBED_COLORS.DEFAULT,
        ramadanModeEnabled: Config.FEATURES.RAMADAN_MODE_ENABLED,
      });

      // Load configuration from database
      await this._loadConfiguration();

      // Create Discord client
      this.client = new Client({
        intents: [
          GatewayIntentBits.Guilds,
          GatewayIntentBits.GuildMessages,
          GatewayIntentBits.MessageContent,
        ],
      });

      // Setup Discord event handlers
      this._setupDiscordEvents();

      // Attach MainController to client for access in commands
      this.client.mainController = this;

      // Initialize CommandKit
      const { CommandKit } = await import("commandkit");
      const { fileURLToPath } = await import("url");
      const path = await import("path");
      const __filename = fileURLToPath(import.meta.url);
      const __dirname = path.dirname(__filename);

      new CommandKit({
        client: this.client,
        commandsPath: path.join(__dirname, "commands"),
        eventsPath: path.join(__dirname, "events"),
        // validationsPath: path.join(__dirname, "validations"),
        devUserIds: Config.PERMISSIONS.OWNER_IDS,
        bulkRegister: true,
      });

      // Initialize managers
      await this._initializeManagers();

      // Initialize services
      await this._initializeServices();

      // Login to Discord
      const token = KeyringProvider.getRequiredSecret(
        "MAIN_CONTROLLER_TOKEN",
        "BOT_TOKEN",
      );
      if (!token) {
        throw new Error("Main controller token is not configured");
      }

      await this.client.login(token);

      this.isInitialized = true;
      logger.custom(
        "✅",
        "Main Controller initialized successfully!",
        "MainController",
      );
    } catch (error) {
      logger.failure(
        "Failed to initialize Main Controller",
        "MainController",
        error,
      );
      throw error;
    }
  }

  /**
   * Load configuration from database
   * @private
   */
  async _loadConfiguration() {
    try {
      logger.debug("Loading configuration from database...", "MainController");

      // Load other config as needed
      const embedColor =
        this.systemSettingsRepository.getString("ui.embed_color");
      if (embedColor) {
        Config.DISCORD.EMBED_COLORS.DEFAULT = embedColor;
      }

      Config.PERMISSIONS.OWNER_IDS =
        this.systemSettingsRepository.getStringArray(
          "system.owner_ids",
          Config.PERMISSIONS.OWNER_IDS,
        );
      Config.FEATURES.RAMADAN_MODE_ENABLED =
        this.systemSettingsRepository.getBoolean(
          "feature.ramadan_mode_enabled",
          Config.FEATURES.RAMADAN_MODE_ENABLED,
        );
    } catch (error) {
      logger.warn(
        "Failed to load some configuration, using defaults",
        "MainController",
        error,
      );
    }
  }

  /**
   * Initialize all managers
   * @private
   */
  async _initializeManagers() {
    logger.debug("Initializing managers...", "MainController");

    // Audit Manager (Initialize first)
    this.auditManager = new AuditManager(this);
    await this.auditManager.initialize();

    // Integrity Service (needed before token/bootstrap repair)
    this.integrityService = new IntegrityService(this);
    await this.integrityService.initialize();

    // Token Manager (Move up - needed for bot startup)
    this.tokenManager = new TokenManager(this);
    await this.tokenManager.initialize();

    // Bot Profile Manager (Move up - needed for bot startup)
    this.botProfileManager = new BotProfileManager(this);
    await this.botProfileManager.initialize();

    // Profile Service (Needed before bot restore/runtime profile sync)
    this.profileService = new ProfileService(this);
    await this.profileService.initialize();

    // License Manager
    this.licenseManager = new LicenseManager(this);
    await this.licenseManager.initialize();

    // Subscription Manager (Needed for bot startup)
    this.subscriptionManager = new SubscriptionManager(this);
    await this.subscriptionManager.initialize();

    // Subscription Service (Needed for guarded bot startup/restore)
    this.subscriptionService = new SubscriptionService(this);
    await this.subscriptionService.initialize();

    // SubController Manager (Must be last - triggers bot restoration)
    this.subControllerManager = new SubControllerManager(this);
    await this.subControllerManager.initialize();

    logger.success("All managers initialized", "MainController");
  }

  /**
   * Initialize all services
   * @private
   */
  async _initializeServices() {
    logger.debug("Initializing services...", "MainController");

    // Notification Service
    this.notificationService = new NotificationService(this);
    await this.notificationService.initialize(this.client);

    // Authorization service
    this.authorizationService = new AuthorizationService(this);
    await this.authorizationService.initialize();

    // License Service
    this.licenseService = new LicenseService(this);
    await this.licenseService.initialize();

    // Token Stock Service (new)
    this.tokenStockService = new TokenStockService(this);
    await this.tokenStockService.initialize();

    // Subscription bot orchestration
    this.subscriptionBotService = new SubscriptionBotService(this);
    await this.subscriptionBotService.initialize();

    // Token lifecycle service
    this.tokenLifecycleService = new TokenLifecycleService(this);
    await this.tokenLifecycleService.initialize();

    // Bot runtime control surface
    this.botControlService = new BotControlService(this);
    await this.botControlService.initialize();

    // System observability surface
    this.systemControlService = new SystemControlService(this);
    await this.systemControlService.initialize();

    // Interactive help surface
    this.helpService = new HelpService(this);
    await this.helpService.initialize();

    // Invite retrieval surface
    this.inviteService = new InviteService(this);
    await this.inviteService.initialize();

    // Custom emoji registry and sync surface
    this.emojiService = new EmojiService(this);
    await this.emojiService.initialize();
    await this.emojiService.syncAllRunningBots();

    logger.success("All services initialized", "MainController");
  }

  registerShutdownHook(hook) {
    if (typeof hook !== "function") {
      throw new Error("Shutdown hook must be a function.");
    }

    this.shutdownHooks.add(hook);
    return () => this.shutdownHooks.delete(hook);
  }

  /**
   * Setup Discord client event handlers
   * @private
   */
  _setupDiscordEvents() {
    this.client.once("clientReady", async () => {
      logger.custom(
        "🤖",
        `Logged in as ${this.client.user.tag}`,
        "MainController",
      );

      // Start presence rotation
      this._startPresenceRotation();

      logger.success("Main Controller is ready!", "MainController");
    });

    this.client.on("error", (error) => {
      logger.error("Discord client error", "MainController", error);
    });

    this.client.on("warn", (warning) => {
      logger.warn(warning, "MainController");
    });

    // Handle disconnections
    this.client.on("shardDisconnect", (event) => {
      logger.warn(`Shard disconnected: ${event.code}`, "MainController");
    });

    this.client.on("shardResume", () => {
      logger.info("Shard resumed", "MainController");
    });
  }

  /**
   * Start rotating bot presence
   * @private
   */
  _startPresenceRotation() {
    if (this.presenceInterval) clearInterval(this.presenceInterval);

    // Initial update
    this._updatePresence();

    // Set interval
    this.presenceInterval = setInterval(
      () => this._updatePresence(),
      Config.DISCORD.PRESENCE.INTERVAL || 30000,
    );
  }

  /**
   * Update bot presence with a random activity
   * @private
   */
  async _updatePresence() {
    try {
      if (!this.client?.user) return;

      const activities = Config.DISCORD.PRESENCE.ACTIVITIES;
      if (!activities || activities.length === 0) return;

      // Pick random activity
      const activityTemplate =
        activities[Math.floor(Math.random() * activities.length)];

      // Get stats for placeholders
      const stats = await this.getStatistics();

      const placeholders = {
        "{botCount}": stats.subControllers?.total || 0,
        "{onlineBots}": stats.subControllers?.online || 0,
        "{offlineBots}": stats.subControllers?.offline || 0,
        "{serverCount}": this.client.guilds.cache.size,
        "{userCount}": this.client.guilds.cache.reduce(
          (acc, guild) => acc + (guild.memberCount || 0),
          0,
        ),
        "{activeSubs}": stats.subscriptions?.active || 0,
        "{expiringSubs}": stats.subscriptions?.expiring || 0,
        "{expiredSubs}": stats.subscriptions?.expired || 0,
        "{totalSubs}": stats.subscriptions?.total || 0,
        "{uptime}": this._formatUptime(process.uptime()),
        "{memory}": `${Math.round(process.memoryUsage().rss / 1024 / 1024)}MB`,
      };

      // Replace placeholders
      let activityName = activityTemplate.name;
      for (const [placeholder, value] of Object.entries(placeholders)) {
        activityName = activityName.replaceAll(placeholder, value.toString());
      }

      // Set presence
      this.client.user.setPresence({
        status: activityTemplate.status || Config.DISCORD.PRESENCE.STATUS,
        activities: [
          {
            name: activityName,
            type: ActivityType[activityTemplate.type],
          },
        ],
      });
    } catch (error) {
      logger.error("Failed to update presence", "MainController", error);
    }
  }

  /**
   * Format seconds into human readable uptime
   * @private
   */
  _formatUptime(seconds) {
    const days = Math.floor(seconds / (3600 * 24));
    const hours = Math.floor((seconds % (3600 * 24)) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);

    const parts = [];
    if (days > 0) parts.push(`${days}d`);
    if (hours > 0) parts.push(`${hours}h`);
    if (minutes > 0) parts.push(`${minutes}m`);

    return parts.length > 0 ? parts.join(" ") : "< 1m";
  }

  /**
   * Setup graceful shutdown handlers
   * @private
   */
  _setupShutdownHandlers() {
    const shutdownHandler = async (signal) => {
      if (this.isShuttingDown) return;
      this.isShuttingDown = true;

      logger.custom(
        "🛑",
        `Received ${signal} - Initiating graceful shutdown...`,
        "MainController",
      );
      await this.shutdown();
      process.exit(0);
    };

    process.on("SIGINT", () => shutdownHandler("SIGINT"));
    process.on("SIGTERM", () => shutdownHandler("SIGTERM"));

    // Handle uncaught errors
    process.on("unhandledRejection", (error) => {
      logger.error("Unhandled Promise Rejection", "MainController", error);
    });

    process.on("uncaughtException", (error) => {
      logger.error("Uncaught Exception", "MainController", error);
      this.shutdown().then(() => process.exit(1));
    });
  }

  /**
   * Check if user is an owner
   * @param {string} userId - Discord user ID
   * @returns {Promise<boolean>} True if user is an owner
   */
  async isOwner(userId) {
    if (this.authorizationService) {
      const actor = await this.authorizationService.resolveActorContext({
        userId,
      });
      return actor.isSystemOwner;
    }

    const owners = this.systemSettingsRepository.getStringArray(
      "system.owner_ids",
      [],
    );
    return owners.includes(userId);
  }

  /**
   * Get system statistics
   * @returns {Object} System statistics
   */
  async getStatistics() {
    try {
      const subControllerStats = this.subControllerManager.getStatistics();
      const activeSubscriptions =
        await this.subscriptionManager.getActiveSubscriptions();
      const expiredSubscriptions =
        await this.subscriptionManager.getExpiredSubscriptions();
      const expiringSubscriptions =
        await this.subscriptionManager.getExpiringSubscriptions(7);

      return {
        subControllers: subControllerStats,
        subscriptions: {
          active: activeSubscriptions.length,
          expired: expiredSubscriptions.length,
          expiring: expiringSubscriptions.length,
          total: activeSubscriptions.length + expiredSubscriptions.length,
        },
        uptime: process.uptime(),
        memoryUsage: process.memoryUsage(),
      };
    } catch (error) {
      logger.error("Failed to get statistics", "MainController", error);
      throw error;
    }
  }

  /**
   * Graceful shutdown
   */
  async shutdown() {
    try {
      logger.custom(
        "🔄",
        "Starting graceful shutdown sequence...",
        "MainController",
      );

      for (const hook of [...this.shutdownHooks]) {
        try {
          await hook();
        } catch (error) {
          logger.error("Shutdown hook failed", "MainController", error);
        }
      }

      // Stop managers
      if (this.subscriptionManager) {
        await this.subscriptionManager.shutdown();
      }

      if (this.subControllerManager) {
        await this.subControllerManager.shutdown();
      }

      if (this.licenseManager) {
        await this.licenseManager.shutdown();
      }

      if (this.botProfileManager) {
        await this.botProfileManager.shutdown();
      }

      if (this.tokenManager) {
        await this.tokenManager.shutdown();
      }

      // Stop services
      if (this.notificationService) {
        await this.notificationService.shutdown();
      }

      // Clear presence interval
      if (this.presenceInterval) {
        clearInterval(this.presenceInterval);
      }

      // Destroy Discord client
      if (this.client) {
        this.client.destroy();
      }

      const apiApp = getRegisteredApiApplication();
      if (apiApp?.close) {
        try {
          await apiApp.close();
        } catch (error) {
          logger.error("Failed to close API application", "MainController", error);
        }
      }

      clearRegisteredMainController();

      logger.success("Main Controller shutdown complete", "MainController");
    } catch (error) {
      logger.error("Error during shutdown", "MainController", error);
      throw error;
    }
  }
}

export default MainController;
