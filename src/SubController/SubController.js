/**
 * Sub-Controller
 * Integrated Music Bot Manager
 * Directly managed by Main Controller in the same process
 */

import logger from "../shared/utils/logger.js";
import BotManager from "./managers/BotManager.js";

export class SubController {
  constructor(mainController) {
    this.mainController = mainController; // Reference back to main
    this.botManager = null;
    this.isInitialized = false;
  }

  /**
   * Initialize the Sub-Controller
   */
  async initialize() {
    try {
      logger.custom(
        "🎵",
        "Initializing Local Sub-Controller System...",
        "SubController",
      );

      // Initialize Bot Manager
      this.botManager = new BotManager(this);
      await this.botManager.initialize();

      // Clear all temporary channel assignments so every bot starts in "permanent only" state
      if (this.mainController?.botProfileManager?.clearAllTempChannels) {
        await this.mainController.botProfileManager.clearAllTempChannels();
      }

      // Auto-start active subscriptions
      // We can now access MainController's SubscriptionManager directly!
      await this.restoreActiveBots();

      this.isInitialized = true;
      logger.success("Local Sub-Controller initialized", "SubController");
    } catch (error) {
      logger.failure(
        "Failed to initialize Sub-Controller",
        "SubController",
        error,
      );
      throw error;
    }
  }

  /**
   * Restore and start all bots that should be running
   * Uses strategy based on Config.STARTUP.MODE
   */
  async restoreActiveBots() {
    try {
      const Config = (await import("../config/config.js")).default;
      const mode = Config.STARTUP.MODE.toLowerCase();

      logger.info(
        `Restoring active bots using ${mode} mode...`,
        "SubController",
      );

      const activeBots =
        await this.mainController.subscriptionManager.getActiveBots();
      const startableBots = [];

      for (const bot of activeBots) {
        try {
          await this.mainController.subscriptionService.ensureStartable(
            bot.botId,
            {
              source: "startup_restore",
              serverId: bot.serverId,
            },
          );
          startableBots.push(bot);
        } catch (error) {
          logger.warn(
            `Skipping bot ${bot.botId} during restore: ${error.message}`,
            "SubController",
          );
        }
      }

      if (startableBots.length === 0) {
        logger.info("No active bots to restore", "SubController");
        return;
      }

      // Log memory at start if enabled
      if (Config.STARTUP.LOG_MEMORY) {
        this._logMemoryUsage("Before bot startup");
      }

      let count = 0;

      // Choose startup strategy based on mode
      switch (mode) {
        case "sequential":
          count = await this._restoreBotsSequential(
            startableBots,
            Config.STARTUP,
          );
          break;

        case "batched":
          count = await this._restoreBotsBatched(
            startableBots,
            Config.STARTUP,
          );
          break;

        case "parallel":
        default:
          count = await this._restoreBotsParallel(
            startableBots,
            Config.STARTUP,
          );
          break;
      }

      // Log final memory if enabled
      if (Config.STARTUP.LOG_MEMORY) {
        this._logMemoryUsage("After bot startup");
      }

      logger.success(`Restored ${count} active bots`, "SubController");
    } catch (error) {
      logger.error("Error restoring bots", "SubController", error);
    }
  }

  /**
   * Restore bots in parallel (all at once)
   * @private
   */
  async _restoreBotsParallel(activeBots, config) {
    logger.debug("Starting all bots in parallel...", "SubController");

    const results = await Promise.allSettled(
      activeBots.map((bot) => this.botManager.startBot(bot.botId, bot)),
    );

    let count = 0;
    results.forEach((result, index) => {
      if (result.status === "fulfilled") {
        count++;
      } else {
        logger.error(
          `Failed to restore bot ${activeBots[index].botId}`,
          "SubController",
          result.reason,
        );
      }
    });

    return count;
  }

  /**
   * Restore bots one at a time (sequential)
   * @private
   */
  async _restoreBotsSequential(activeBots, config) {
    logger.debug(
      `Starting bots sequentially with ${config.SEQUENTIAL_DELAY}ms delay...`,
      "SubController",
    );

    let count = 0;

    for (let i = 0; i < activeBots.length; i++) {
      const sub = activeBots[i];

      try {
        logger.info(
          `Starting bot ${i + 1}/${activeBots.length}: ${sub.botId}`,
          "SubController",
        );

        await this.botManager.startBot(sub.botId, sub);
        count++;

        // Wait for bot to be ready before starting next
        if (config.WAIT_FOR_READY) {
          await this._waitForBotReady(sub.botId, config.READY_TIMEOUT);
        }

        // Add delay before next bot (except for last bot)
        if (i < activeBots.length - 1) {
          logger.debug(
            `Waiting ${config.SEQUENTIAL_DELAY}ms before starting next bot...`,
            "SubController",
          );
          await this._sleep(config.SEQUENTIAL_DELAY);

          // Log memory between bots if enabled
          if (config.LOG_MEMORY) {
            this._logMemoryUsage(`After bot ${i + 1}/${activeBots.length}`);
          }
        }
      } catch (err) {
        // Redundant logging removed: Errors are already logged by MusicBot/BotManager
        /*
        logger.error(
          `Failed to restore bot ${sub.botId}`,
          "SubController",
          err,
        );
        */
      }
    }

    return count;
  }

  /**
   * Restore bots in batches
   * @private
   */
  async _restoreBotsBatched(activeBots, config) {
    logger.debug(
      `Starting bots in batches of ${config.BATCH_SIZE} with ${config.BATCH_DELAY}ms delay...`,
      "SubController",
    );

    let count = 0;
    const batchSize = Math.max(1, config.BATCH_SIZE);

    for (let i = 0; i < activeBots.length; i += batchSize) {
      const batch = activeBots.slice(i, i + batchSize);
      const batchNum = Math.floor(i / batchSize) + 1;
      const totalBatches = Math.ceil(activeBots.length / batchSize);

      logger.info(
        `Starting batch ${batchNum}/${totalBatches} (${batch.length} bots)`,
        "SubController",
      );

      // Start all bots in this batch in parallel
      const results = await Promise.allSettled(
        batch.map((sub) => this.botManager.startBot(sub.botId, sub)),
      );

      results.forEach((result, index) => {
        if (result.status === "fulfilled") {
          count++;
        } else {
          // Redundant logging removed: Errors are already logged by MusicBot/BotManager
          /*
          logger.error(
            `Failed to restore bot ${batch[index].botId}`,
            "SubController",
            result.reason,
          );
          */
        }
      });

      // Wait for batch to be ready before next batch
      if (config.WAIT_FOR_READY) {
        await Promise.all(
          batch.map((sub) =>
            this._waitForBotReady(sub.botId, config.READY_TIMEOUT),
          ),
        );
      }

      // Add delay before next batch (except for last batch)
      if (i + batchSize < activeBots.length) {
        logger.debug(
          `Waiting ${config.BATCH_DELAY}ms before starting next batch...`,
          "SubController",
        );
        await this._sleep(config.BATCH_DELAY);

        // Log memory between batches if enabled
        if (config.LOG_MEMORY) {
          this._logMemoryUsage(`After batch ${batchNum}/${totalBatches}`);
        }
      }
    }

    return count;
  }

  /**
   * Wait for a bot to be fully ready
   * @private
   */
  async _waitForBotReady(botId, timeout) {
    const bot = this.botManager.getBot(botId);
    if (!bot) {
      logger.debug(
        `Bot ${botId} not found, skipping ready wait`,
        "SubController",
      );
      return;
    }

    // If bot is already ready, return immediately
    if (bot.isReady) {
      return;
    }

    // Otherwise wait for ready event (with timeout)
    return new Promise((resolve) => {
      const timeoutHandle = setTimeout(() => {
        logger.warn(
          `Bot ${botId} didn't become ready within ${timeout}ms`,
          "SubController",
        );
        resolve();
      }, timeout);

      bot.client.once("clientReady", () => {
        clearTimeout(timeoutHandle);
        logger.debug(`Bot ${botId} is ready`, "SubController");
        resolve();
      });
    });
  }

  /**
   * Sleep utility
   * @private
   */
  _sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Log current memory usage
   * @private
   */
  _logMemoryUsage(label) {
    const usage = process.memoryUsage();
    const rss = Math.round(usage.rss / 1024 / 1024);
    const heapUsed = Math.round(usage.heapUsed / 1024 / 1024);
    const heapTotal = Math.round(usage.heapTotal / 1024 / 1024);
    const external = Math.round(usage.external / 1024 / 1024);

    logger.custom(
      "📊",
      `[MEMORY] ${label} - RSS: ${rss}MB | Heap Used: ${heapUsed}MB | Heap Total: ${heapTotal}MB | External: ${external}MB`,
      "SubController",
    );
  }

  // ==========================================
  //  DIRECT METHODS (Called by MainController)
  // ==========================================

  /**
   * Start a bot
   * @param {string} botId
   * @param {object} subscriptionData
   */
  async startBot(botId, subscriptionData) {
    return await this.botManager.startBot(botId, subscriptionData);
  }

  /**
   * Stop a bot
   * @param {string} botId
   */
  async stopBot(botId) {
    return await this.botManager.stopBot(botId);
  }

  /**
   * Restart a bot
   * @param {string} botId
   */
  async restartBot(botId) {
    return await this.botManager.restartBot(botId);
  }

  /**
   * Update a bot's profile live
   * @param {string} botId
   * @param {object} profileUpdate
   */
  async updateBotProfile(botId, profileUpdate) {
    // Find if bot is running
    if (this.botManager.isBotRunning(botId)) {
      return await this.botManager.updateBotProfile(botId, profileUpdate);
    }
    // If not running, data is already in DB (handled by ProfileManager), so nothing to do live.
  }

  /**
   * Get all bots for a specific server
   */
  getBotsForServer(serverId) {
    return this.botManager.getBotsForServer(serverId);
  }

  /**
   * Get available (not busy) bots for a specific server
   */
  getAvailableBotsForServer(serverId) {
    return this.botManager.getAvailableBotsForServer(serverId);
  }

  /**
   * Get statistics
   */
  getStatistics() {
    return this.botManager.getStatistics();
  }

  /**
   * Graceful shutdown of all bots
   */
  async shutdown() {
    if (this.botManager) {
      await this.botManager.shutdown();
    }
  }
}

export default SubController;
