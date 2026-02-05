/**
 * License Manager
 * Handles license code generation, validation, and redemption
 */

import crypto from "crypto";
import DatabaseService from "../../shared/database/DatabaseService.js";
import logger from "../../shared/utils/logger.js";
import { parseDuration } from "../../shared/utils/helpers.js";
import { CODE_STATUS } from "../../shared/utils/constants.js";

export class LicenseManager {
  constructor(mainController) {
    this.mainController = mainController;
  }

  /**
   * Initialize license manager
   */
  async initialize() {
    logger.info("Initializing License Manager...", "LicenseManager");
    logger.success("License Manager initialized", "LicenseManager");
  }

  /**
   * Generate unique license code
   * @param {number} length - Code length (default: 12)
   * @returns {string} Generated code
   */
  _generateCodeString(length = 12) {
    return crypto
      .randomBytes(length)
      .toString("hex")
      .slice(0, length)
      .toUpperCase();
  }

  /**
   * Create a new license code
   * @param {string} duration - Duration (e.g., "1mo", "1y")
   * @param {number} maxUses - Maximum uses allowed
   * @param {string} note - Optional note
   * @param {string} createdBy - Creator user ID
   * @returns {Promise<Object>} Created license object
   */
  async createLicense(duration, maxUses = 1, note = "", createdBy = "System") {
    try {
      // Validate duration format
      parseDuration(duration);

      const code = `DevR-${this._generateCodeString(12)}`;

      const license = {
        code,
        duration,
        maxUses,
        usedCount: 0,
        note,
        createdAt: new Date().toISOString(),
        createdBy,
        status: CODE_STATUS.ACTIVE,
        usedBy: [], // Track who used it
      };

      // Save to database
      await DatabaseService.push("codes", "list", license);

      logger.success(
        `License created: ${code} - ${duration}`,
        "LicenseManager",
      );

      return license;
    } catch (error) {
      logger.error("Failed to create license", "LicenseManager", error);
      throw error;
    }
  }

  /**
   * Validate and use a license code
   * @param {string} code - License code
   * @param {string} userId - User ID redeeming the code
   * @returns {Promise<Object>} License details
   */
  async validateAndUseLicense(code, userId) {
    try {
      const licenses = (await DatabaseService.get("codes", "list")) || [];
      const index = licenses.findIndex((l) => l.code === code);

      if (index === -1) {
        throw new Error("Invalid license code. Please check and try again.");
      }

      const license = licenses[index];

      // Check status
      if (license.status === CODE_STATUS.DISABLED) {
        throw new Error("This license code has been disabled.");
      }

      if (license.status === CODE_STATUS.EXPIRED) {
        throw new Error("This license code has expired.");
      }

      // Check usage count
      if (license.usedCount >= license.maxUses) {
        throw new Error("This license code has reached its usage limit.");
      }

      // Check if user already used this code
      if (license.usedBy.includes(userId)) {
        throw new Error("You have already used this license code.");
      }

      // Update license
      license.usedCount += 1;
      license.usedBy.push(userId);

      if (license.usedCount >= license.maxUses) {
        license.status = CODE_STATUS.USED;
      }

      license.lastUsedAt = new Date().toISOString();
      license.lastUsedBy = userId;

      licenses[index] = license;
      await DatabaseService.set("codes", "list", licenses);

      logger.info(
        `License redeemed: ${code} by user ${userId}`,
        "LicenseManager",
      );

      return {
        valid: true,
        duration: license.duration,
        note: license.note,
        code: license.code,
      };
    } catch (error) {
      logger.error(
        `Failed to validate license: ${error.message}`,
        "LicenseManager",
      );
      throw error;
    }
  }

  /**
   * Get all licenses
   * @returns {Promise<Array>} Array of licenses
   */
  async getAllLicenses() {
    try {
      return (await DatabaseService.get("codes", "list")) || [];
    } catch (error) {
      logger.error("Failed to get licenses", "LicenseManager", error);
      throw error;
    }
  }

  /**
   * Get licenses by status
   * @param {string} status - License status
   * @returns {Promise<Array>} Filtered licenses
   */
  async getLicensesByStatus(status) {
    try {
      const licenses = await this.getAllLicenses();
      return licenses.filter((l) => l.status === status);
    } catch (error) {
      logger.error("Failed to get licenses by status", "LicenseManager", error);
      throw error;
    }
  }

  /**
   * Delete a license
   * @param {string} code - License code
   * @returns {Promise<void>}
   */
  async deleteLicense(code) {
    try {
      const licenses = (await DatabaseService.get("codes", "list")) || [];
      const filtered = licenses.filter((l) => l.code !== code);

      await DatabaseService.set("codes", "list", filtered);

      logger.info(`License deleted: ${code}`, "LicenseManager");
    } catch (error) {
      logger.error("Failed to delete license", "LicenseManager", error);
      throw error;
    }
  }

  /**
   * Disable a license
   * @param {string} code - License code
   * @returns {Promise<void>}
   */
  async disableLicense(code) {
    try {
      const licenses = (await DatabaseService.get("codes", "list")) || [];
      const index = licenses.findIndex((l) => l.code === code);

      if (index === -1) {
        throw new Error("License not found");
      }

      licenses[index].status = CODE_STATUS.DISABLED;
      licenses[index].disabledAt = new Date().toISOString();

      await DatabaseService.set("codes", "list", licenses);

      logger.info(`License disabled: ${code}`, "LicenseManager");
    } catch (error) {
      logger.error("Failed to disable license", "LicenseManager", error);
      throw error;
    }
  }

  /**
   * Get license statistics
   * @returns {Object} License statistics
   */
  async getStatistics() {
    try {
      const licenses = await this.getAllLicenses();

      return {
        total: licenses.length,
        active: licenses.filter((l) => l.status === CODE_STATUS.ACTIVE).length,
        used: licenses.filter((l) => l.status === CODE_STATUS.USED).length,
        disabled: licenses.filter((l) => l.status === CODE_STATUS.DISABLED)
          .length,
        totalUses: licenses.reduce((sum, l) => sum + l.usedCount, 0),
      };
    } catch (error) {
      logger.error("Failed to get license statistics", "LicenseManager", error);
      throw error;
    }
  }

  /**
   * Shutdown the manager
   */
  async shutdown() {
    logger.info("License Manager shutdown complete", "LicenseManager");
  }
}

export default LicenseManager;
