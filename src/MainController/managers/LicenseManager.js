/**
 * License Manager
 * Handles license code generation, validation, and redemption
 * Updated for SQLite and Multi-Bot Support
 */

import crypto from "crypto";
import logger from "../../shared/utils/logger.js";
import {
  parseDuration,
  durationToMinutes,
} from "../../shared/utils/helpers.js";
import { CODE_STATUS } from "../../shared/utils/constants.js";
import LicenseRepository from "../../shared/database/repositories/LicenseRepository.js";

export class LicenseManager {
  constructor(mainController) {
    this.mainController = mainController;
    this.licenseRepository = new LicenseRepository();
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
   * @param {number} maxBotsPerUse - Bots allowed per redemption
   * @returns {Promise<Object>} Created license object
   */
  async createLicense(
    duration,
    maxUses = 1,
    note = "",
    createdBy = "System",
    maxBotsPerUse = 1,
    expiresAt = null,
  ) {
    try {
      parseDuration(duration);
      const code = `DevR-${this._generateCodeString(12)}`;
      const license = this.licenseRepository.create({
        code,
        duration,
        maxUses,
        maxBotsPerUse,
        note,
        status: CODE_STATUS.ACTIVE,
        createdBy,
        expiresAt,
      });

      // Audit Log
      await this.mainController.auditManager.log({
        category: "code_generates",
        action: "License Code Generated",
        userId: createdBy,
        details: { code, duration, maxUses, maxBotsPerUse, expiresAt },
      });

      if (this.mainController.notificationService) {
        this.mainController.notificationService
          .notifyCodeCreated(createdBy, {
            code,
            duration,
            maxUses,
            maxBotsPerUse,
            note,
            expiresAt,
          })
          .catch((err) =>
            logger.debug(
              `Notify code created failed: ${err?.message}`,
              "LicenseManager",
            ),
          );
      }

      logger.success(
        `License created: ${code} - ${duration} (${maxBotsPerUse} bots)`,
        "LicenseManager",
      );
      return license;
    } catch (error) {
      logger.error("Failed to create license", "LicenseManager", error);
      throw error;
    }
  }

  /**
   * Validate a license code without using it
   */
  async validateLicense(code, userId) {
    try {
      const license = this.licenseRepository.findByCode(code);
      if (!license) throw new Error("Invalid license code.");

      if (license.status === CODE_STATUS.DISABLED)
        throw new Error("This license code has been disabled.");
      if (license.status === CODE_STATUS.EXPIRED)
        throw new Error("This license code has expired.");
      if (
        license.expiresAt &&
        Number.isFinite(new Date(license.expiresAt).getTime()) &&
        new Date(license.expiresAt).getTime() <= Date.now()
      ) {
        throw new Error("This license code has expired.");
      }
      if (license.usedCount >= license.maxUses)
        throw new Error("This license code has reached its usage limit.");

      if (userId) {
        const alreadyUsed = this.licenseRepository.findUsageByBeneficiary(
          code,
          userId,
        );
        if (alreadyUsed) {
          throw new Error(
            "This license code has already been used by this subscription owner.",
          );
        }
      }

      return {
        valid: true,
        duration: license.duration,
        maxBots: license.maxBotsPerUse,
        code: license.code,
      };
    } catch (error) {
      throw error;
    }
  }

  /**
   * Validate AND use a license code
   * Note: subscription_id must be provided to record usage
   */
  async validateAndUseLicense(code, userId, subscriptionId = null) {
    try {
      const operation = subscriptionId
        ? "extend_subscription"
        : "create_subscription";

      return this.consumeLicenseUsage({
        code,
        actorUserId: userId,
        beneficiaryUserId: userId,
        subscriptionId,
        operation,
      });
    } catch (error) {
      logger.error(`Validation failed: ${error.message}`, "LicenseManager");
      throw error;
    }
  }

  async consumeLicenseUsage({
    code,
    actorUserId,
    beneficiaryUserId,
    subscriptionId = null,
    operation = "redeem",
  }) {
    if (!subscriptionId) {
      throw new Error("subscriptionId is required for license consumption.");
    }

    try {
      const license = this.licenseRepository.findByCode(code);
      if (!license) throw new Error("Invalid license code.");

      await this.validateLicense(code, beneficiaryUserId);

      const newUsedCount = license.usedCount + 1;
      const newStatus =
        newUsedCount >= license.maxUses
          ? CODE_STATUS.USED
          : CODE_STATUS.ACTIVE;

      let timeExtensionMinutes = null;
      try {
        timeExtensionMinutes = Math.round(durationToMinutes(license.duration));
      } catch {
        timeExtensionMinutes = null;
      }

      const usageId = this.licenseRepository.consumeUsage({
        code,
        nextUsedCount: newUsedCount,
        nextStatus: newStatus,
        subscriptionId,
        timeExtensionMinutes,
        actorUserId,
        beneficiaryUserId,
        operation,
      });

      if (
        newUsedCount >= license.maxUses &&
        this.mainController.notificationService &&
        license.createdBy
      ) {
        this.mainController.notificationService
          .notifyCodeExhausted(code, license.createdBy)
          .catch((err) =>
            logger.debug(
              `Notify code exhausted failed: ${err?.message}`,
              "LicenseManager",
            ),
          );
      }

      return {
        valid: true,
        duration: license.duration,
        maxBots: license.maxBotsPerUse,
        code: license.code,
        usageId,
      };
    } catch (error) {
      logger.error(`Validation failed: ${error.message}`, "LicenseManager");
      throw error;
    }
  }

  /**
   * Revert license usage (rollback)
   */
  async revertLicenseUsage(code, userId) {
    try {
      const usage = this.licenseRepository.findLatestUsageByBeneficiary(
        code,
        userId,
      );
      if (usage?.id) {
        return this.revertUsageRecord(usage.id);
      }

      logger.info(`License usage reverted for ${code}`, "LicenseManager");
      return true;
    } catch (error) {
      logger.error(`Failed to revert license ${code}`, "LicenseManager", error);
      return false;
    }
  }

  async revertUsageRecord(usageId) {
    try {
      const reverted = this.licenseRepository.revertUsageById(
        usageId,
        CODE_STATUS.ACTIVE,
        CODE_STATUS.USED,
      );
      if (!reverted) return false;

      logger.info(
        `License usage record reverted for ${reverted.code} (#${usageId})`,
        "LicenseManager",
      );
      return true;
    } catch (error) {
      logger.error("Failed to revert usage record", "LicenseManager", error);
      return false;
    }
  }

  /**
   * Get all licenses
   * @returns {Promise<Array>} Array of licenses
   */
  async getAllLicenses() {
    try {
      return this.licenseRepository.listAll();
    } catch (error) {
      logger.error("Failed to get licenses", "LicenseManager", error);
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
      this.licenseRepository.deleteByCode(code);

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
      this.licenseRepository.updateStatus(code, CODE_STATUS.DISABLED);

      logger.info(`License disabled: ${code}`, "LicenseManager");
    } catch (error) {
      logger.error("Failed to disable license", "LicenseManager", error);
      throw error;
    }
  }

  /**
   * Get statistics
   */
  async getStatistics() {
    return (
      this.licenseRepository.getStats() || {
        total: 0,
        active: 0,
        used: 0,
        totalUses: 0,
      }
    );
  }

  async shutdown() {}
}

export default LicenseManager;
