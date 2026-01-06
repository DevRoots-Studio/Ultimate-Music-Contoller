/**
 * Command Poller Service
 * Polls Main Controller for pending commands and executes them
 */

import logger from "../../shared/utils/logger.js";
import DatabaseService from "../../shared/database/DatabaseService.js";

export class CommandPoller {
  constructor(subController) {
    this.subController = subController;
    this.pollingInterval = null;
    this.isPolling = false;
    this.pollIntervalMs = 5000; // Poll every 5 seconds
  }

  /**
   * Initialize the Command Poller
   */
  async initialize() {
    try {
      logger.info("Initializing Command Poller...", "CommandPoller");
      this.startPolling();
      logger.success("Command Poller initialized", "CommandPoller");
    } catch (error) {
      logger.error(
        "Failed to initialize Command Poller",
        "CommandPoller",
        error
      );
      throw error;
    }
  }

  /**
   * Start polling for commands
   */
  startPolling() {
    if (this.isPolling) {
      logger.warn("Command Poller is already running", "CommandPoller");
      return;
    }

    this.isPolling = true;
    logger.info(
      `Starting command polling (interval: ${this.pollIntervalMs}ms)`,
      "CommandPoller"
    );

    // Poll immediately
    this._pollCommands();

    // Then poll at intervals
    this.pollingInterval = setInterval(() => {
      this._pollCommands();
    }, this.pollIntervalMs);
  }

  /**
   * Stop polling for commands
   */
  stopPolling() {
    if (!this.isPolling) {
      return;
    }

    logger.info("Stopping command polling...", "CommandPoller");
    this.isPolling = false;

    if (this.pollingInterval) {
      clearInterval(this.pollingInterval);
      this.pollingInterval = null;
    }

    logger.success("Command polling stopped", "CommandPoller");
  }

  /**
   * Poll for pending commands
   * @private
   */
  async _pollCommands() {
    try {
      // Get all sub-controllers
      const subControllers =
        (await DatabaseService.get("subcontrollers", "list")) || [];

      // Find this sub-controller
      const thisController = subControllers.find(
        (sc) => sc.serverId === this.subController.serverId
      );
      if (!thisController) {
        return; // Not registered yet
      }

      // Get pending commands
      const commands = thisController.commandQueue || [];
      if (commands.length === 0) {
        return; // No commands
      }

      logger.debug(
        `Found ${commands.length} pending command(s)`,
        "CommandPoller"
      );

      // Process each command
      for (const command of commands) {
        await this._executeCommand(command);
      }

      // Clear the command queue
      await this._clearCommandQueue(thisController);
    } catch (error) {
      logger.error("Error polling commands", "CommandPoller", error);
    }
  }

  /**
   * Execute a command
   * @private
   * @param {object} command - Command object
   */
  async _executeCommand(command) {
    try {
      logger.info(`Executing command: ${command.type}`, "CommandPoller");

      switch (command.type) {
        case "START_BOT":
          await this._handleStartBot(command);
          break;

        case "STOP_BOT":
          await this._handleStopBot(command);
          break;

        case "RESTART_BOT":
          await this._handleRestartBot(command);
          break;

        case "UPDATE_BOT_PROFILE":
          await this._handleUpdateBotProfile(command);
          break;

        case "SHUTDOWN":
          await this._handleShutdown(command);
          break;

        default:
          logger.warn(`Unknown command type: ${command.type}`, "CommandPoller");
      }

      logger.success(`Command executed: ${command.type}`, "CommandPoller");
    } catch (error) {
      logger.error(
        `Failed to execute command: ${command.type}`,
        "CommandPoller",
        error
      );
    }
  }

  /**
   * Handle START_BOT command
   * @private
   */
  async _handleStartBot(command) {
    const { botId, subscription } = command.data;
    await this.subController.botManager.startBot(botId, subscription);
  }

  /**
   * Handle STOP_BOT command
   * @private
   */
  async _handleStopBot(command) {
    const { botId } = command.data;
    await this.subController.botManager.stopBot(botId);
  }

  /**
   * Handle RESTART_BOT command
   * @private
   */
  async _handleRestartBot(command) {
    const { botId } = command.data;
    await this.subController.botManager.restartBot(botId);
  }

  /**
   * Handle UPDATE_BOT_PROFILE command
   * @private
   */
  async _handleUpdateBotProfile(command) {
    const { botId, profileUpdate } = command.data;
    await this.subController.botManager.updateBotProfile(botId, profileUpdate);
  }

  /**
   * Handle SHUTDOWN command
   * @private
   */
  async _handleShutdown(command) {
    logger.custom(
      "🛑",
      "Received shutdown command from Main Controller",
      "CommandPoller"
    );
    await this.subController.shutdown();
    process.exit(0);
  }

  /**
   * Clear command queue for this sub-controller
   * @private
   */
  async _clearCommandQueue(subController) {
    try {
      // Get all sub-controllers
      const allControllers =
        (await DatabaseService.get("subcontrollers", "list")) || [];

      // Find and update this controller
      const index = allControllers.findIndex(
        (sc) => sc.serverId === subController.serverId
      );
      if (index !== -1) {
        allControllers[index].commandQueue = [];
        await DatabaseService.set("subcontrollers", "list", allControllers);
      }
    } catch (error) {
      logger.error("Failed to clear command queue", "CommandPoller", error);
    }
  }

  /**
   * Shutdown the Command Poller
   */
  async shutdown() {
    this.stopPolling();
    logger.success("Command Poller shut down", "CommandPoller");
  }
}

export default CommandPoller;
