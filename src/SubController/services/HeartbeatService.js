/**
 * Heartbeat Service
 * Sends periodic heartbeats to the Main Controller to indicate liveness
 */

import logger from "../../shared/utils/logger.js";
import DatabaseService from "../../shared/database/DatabaseService.js";

export class HeartbeatService {
  constructor(subController) {
    this.subController = subController;
    this.heartbeatInterval = null;
    this.isRunning = false;
    this.intervalMs = 30000; // Send heartbeat every 30 seconds
  }

  /**
   * Initialize the Heartbeat Service
   */
  async initialize() {
    try {
      logger.info("Initializing Heartbeat Service...", "HeartbeatService");
      this.startHeartbeat();
      logger.success("Heartbeat Service initialized", "HeartbeatService");
    } catch (error) {
      logger.error(
        "Failed to initialize Heartbeat Service",
        "HeartbeatService",
        error,
      );
      throw error;
    }
  }

  /**
   * Start sending heartbeats
   */
  startHeartbeat() {
    if (this.isRunning) {
      logger.warn("Heartbeat Service is already running", "HeartbeatService");
      return;
    }

    this.isRunning = true;
    logger.info(
      `Starting heartbeat (interval: ${this.intervalMs}ms)`,
      "HeartbeatService",
    );

    // Send immediately
    this._sendHeartbeat();

    // Then send at intervals
    this.heartbeatInterval = setInterval(() => {
      this._sendHeartbeat();
    }, this.intervalMs);
  }

  /**
   * Stop sending heartbeats
   */
  stopHeartbeat() {
    if (!this.isRunning) {
      return;
    }

    logger.info("Stopping heartbeat...", "HeartbeatService");
    this.isRunning = false;

    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }

    logger.success("Heartbeat stopped", "HeartbeatService");
  }

  /**
   * Send a heartbeat to the database
   * @private
   */
  async _sendHeartbeat() {
    try {
      const serverId = this.subController.serverId;

      // Get current list of subcontrollers
      const subcontrollers =
        (await DatabaseService.get("subcontrollers", "list")) || [];
      const index = subcontrollers.findIndex((sc) => sc.serverId === serverId);

      let current;
      if (index === -1) {
        // New subcontroller
        current = { serverId };
        subcontrollers.push(current);
      } else {
        current = subcontrollers[index];
      }

      current.lastHeartbeat = Date.now();
      current.status = "online";

      if (this.subController.getStatistics) {
        current.stats = this.subController.getStatistics();
      }

      if (index !== -1) {
        subcontrollers[index] = current;
      }

      await DatabaseService.set("subcontrollers", "list", subcontrollers);
      logger.debug(`Heartbeat sent for server ${serverId}`, "HeartbeatService");
    } catch (error) {
      logger.error("Failed to send heartbeat", "HeartbeatService", error);
    }
  }

  /**
   * Shutdown the Heartbeat Service
   */
  async shutdown() {
    this.stopHeartbeat();

    // Try to set status to offline before quitting
    try {
      const serverId = this.subController.serverId;
      const subcontrollers =
        (await DatabaseService.get("subcontrollers", "list")) || [];
      const index = subcontrollers.findIndex((sc) => sc.serverId === serverId);

      if (index !== -1) {
        subcontrollers[index].status = "offline";
        await DatabaseService.set("subcontrollers", "list", subcontrollers);
        logger.info(`Marked server ${serverId} as offline`, "HeartbeatService");
      }
    } catch (error) {
      logger.error(
        "Failed to update status on shutdown",
        "HeartbeatService",
        error,
      );
    }

    logger.success("Heartbeat Service shut down", "HeartbeatService");
  }
}

export default HeartbeatService;
