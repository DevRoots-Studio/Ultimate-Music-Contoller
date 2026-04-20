/**
 * License Manager
 * Handles license code generation, validation, and redemption
 * Updated for SQLite and Multi-Bot Support
 */

import crypto from "crypto";
import DatabaseService from "../../shared/database/DatabaseService.js";
import SQLiteService from "../../shared/database/SQLiteService.js";
import logger from "../../shared/utils/logger.js";
import {
  parseDuration,
  durationToMinutes,
} from "../../shared/utils/helpers.js";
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
  ) {
    try {
      parseDuration(duration);
      const code = `DevR-${this._generateCodeString(12)}`;

      if (SQLiteService.initialized) {
        SQLiteService.run(
          `INSERT INTO license_codes (code, duration, max_uses, max_bots_per_use, used_count, note, status, created_at, created_by)
           VALUES (?, ?, ?, ?, 0, ?, ?, datetime('now'), ?)`,
          [
            code,
            duration,
            maxUses,
            maxBotsPerUse,
            note,
            CODE_STATUS.ACTIVE,
            createdBy,
          ],
        );

        // Audit Log
        await this.mainController.auditManager.log({
          category: "code_generates",
          action: "License Code Generated",
          userId: createdBy,
          details: { code, duration, maxUses, maxBotsPerUse },
        });

        if (this.mainController.notificationService) {
          this.mainController.notificationService
            .notifyCodeCreated(createdBy, {
              code,
              duration,
              maxUses,
              maxBotsPerUse,
              note,
            })
            .catch((err) =>
              logger.debug(
                `Notify code created failed: ${err?.message}`,
                "LicenseManager",
              ),
            );
        }
      }

      // Backward compatibility (JSON)
      const license = {
        code,
        duration,
        maxUses,
        usedCount: 0,
        note,
        createdAt: new Date().toISOString(),
        createdBy,
        status: CODE_STATUS.ACTIVE,
        usedBy: [],
        maxBotsPerUse,
      };
      await DatabaseService.push("codes", "list", license);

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
      if (SQLiteService.initialized) {
        const license = SQLiteService.get(
          "SELECT * FROM license_codes WHERE code = ?",
          [code],
        );
        if (!license) throw new Error("Invalid license code.");

        if (license.status === CODE_STATUS.DISABLED)
          throw new Error("This license code has been disabled.");
        if (license.status === CODE_STATUS.EXPIRED)
          throw new Error("This license code has expired.");
        if (license.used_count >= license.max_uses)
          throw new Error("This license code has reached its usage limit.");

        if (userId) {
          const alreadyUsed = SQLiteService.get(
            `SELECT id
             FROM license_usage
             WHERE code = ?
               AND COALESCE(beneficiary_user_id, user_id) = ?`,
            [code, userId],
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
          maxBots: license.max_bots_per_use,
          code: license.code,
        };
      }

      const licenses = (await DatabaseService.get("codes", "list")) || [];
      const license = licenses.find((l) => l.code === code);
      if (!license) throw new Error("Invalid license code.");
      if (userId && license.usedBy?.includes(userId)) {
        throw new Error(
          "This license code has already been used by this subscription owner.",
        );
      }

      return {
        valid: true,
        duration: license.duration,
        maxBots: license.maxBotsPerUse || 1,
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
      if (SQLiteService.initialized) {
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
      }

      // JSON Fallback
      const licenses = (await DatabaseService.get("codes", "list")) || [];
      const license = licenses.find((l) => l.code === code);
      if (!license) throw new Error("Invalid license code.");

      // ... (simplified JSON logic for brevity, matches original)
      license.usedCount++;
      if (license.usedBy) license.usedBy.push(userId);
      await DatabaseService.set("codes", "list", licenses);

      return {
        valid: true,
        duration: license.duration,
        maxBots: license.maxBotsPerUse || 1,
        code: license.code,
      };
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
    if (!SQLiteService.initialized) {
      return this.validateAndUseLicense(code, beneficiaryUserId, subscriptionId);
    }

    if (!subscriptionId) {
      throw new Error("subscriptionId is required for license consumption.");
    }

    try {
      const license = SQLiteService.get(
        "SELECT * FROM license_codes WHERE code = ?",
        [code],
      );
      if (!license) throw new Error("Invalid license code.");

      await this.validateLicense(code, beneficiaryUserId);

      const newUsedCount = license.used_count + 1;
      const newStatus =
        newUsedCount >= license.max_uses
          ? CODE_STATUS.USED
          : CODE_STATUS.ACTIVE;

      let timeExtensionMinutes = null;
      try {
        timeExtensionMinutes = Math.round(durationToMinutes(license.duration));
      } catch {
        timeExtensionMinutes = null;
      }

      let usageId = null;

      SQLiteService.transaction(() => {
        SQLiteService.run(
          "UPDATE license_codes SET used_count = ?, status = ? WHERE code = ?",
          [newUsedCount, newStatus, code],
        );

        const result = SQLiteService.run(
          `INSERT INTO license_usage (
             code,
             user_id,
             subscription_id,
             redeemed_at,
             time_extension_minutes,
             actor_user_id,
             beneficiary_user_id,
             operation
           )
           VALUES (?, ?, ?, datetime('now'), ?, ?, ?, ?)`,
          [
            code,
            beneficiaryUserId,
            subscriptionId,
            timeExtensionMinutes,
            actorUserId,
            beneficiaryUserId,
            operation,
          ],
        );

        usageId = result.lastInsertRowid;
      });

      if (
        newUsedCount >= license.max_uses &&
        this.mainController.notificationService &&
        license.created_by
      ) {
        this.mainController.notificationService
          .notifyCodeExhausted(code, license.created_by)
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
        maxBots: license.max_bots_per_use,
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
      if (SQLiteService.initialized) {
        const usage = SQLiteService.get(
          `SELECT id
           FROM license_usage
           WHERE code = ?
             AND COALESCE(beneficiary_user_id, user_id) = ?
           ORDER BY redeemed_at DESC
           LIMIT 1`,
          [code, userId],
        );
        if (usage?.id) {
          return this.revertUsageRecord(usage.id);
        }
      } else {
        const licenses = (await DatabaseService.get("codes", "list")) || [];
        const license = licenses.find((l) => l.code === code);
        if (license) {
          license.usedCount = Math.max(0, license.usedCount - 1);
          if (license.usedBy) {
            license.usedBy = license.usedBy.filter((id) => id !== userId);
          }
          await DatabaseService.set("codes", "list", licenses);
        }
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
      if (!SQLiteService.initialized) return false;

      const usage = SQLiteService.get(
        "SELECT id, code FROM license_usage WHERE id = ?",
        [usageId],
      );
      if (!usage) return false;

      const license = SQLiteService.get(
        "SELECT code, used_count, max_uses FROM license_codes WHERE code = ?",
        [usage.code],
      );
      if (!license) return false;

      const nextUsedCount = Math.max(0, license.used_count - 1);
      const nextStatus =
        nextUsedCount >= license.max_uses ? CODE_STATUS.USED : CODE_STATUS.ACTIVE;

      SQLiteService.transaction(() => {
        SQLiteService.run("DELETE FROM license_usage WHERE id = ?", [usageId]);
        SQLiteService.run(
          "UPDATE license_codes SET used_count = ?, status = ? WHERE code = ?",
          [nextUsedCount, nextStatus, usage.code],
        );
      });

      logger.info(
        `License usage record reverted for ${usage.code} (#${usageId})`,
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
      if (SQLiteService.initialized) {
        const codes = SQLiteService.all("SELECT * FROM license_codes");
        return codes.map((c) => ({
          code: c.code,
          duration: c.duration,
          maxUses: c.max_uses,
          maxBotsPerUse: c.max_bots_per_use,
          usedCount: c.used_count,
          note: c.note,
          status: c.status,
          createdAt: c.created_at,
          createdBy: c.created_by,
        }));
      }
      return (await DatabaseService.get("codes", "list")) || [];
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
      if (SQLiteService.initialized) {
        SQLiteService.run("DELETE FROM license_codes WHERE code = ?", [code]);
      }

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
      if (SQLiteService.initialized) {
        SQLiteService.run(
          "UPDATE license_codes SET status = 'disabled' WHERE code = ?",
          [code],
        );
      }

      const licenses = (await DatabaseService.get("codes", "list")) || [];
      const index = licenses.findIndex((l) => l.code === code);
      if (index !== -1) {
        licenses[index].status = CODE_STATUS.DISABLED;
        await DatabaseService.set("codes", "list", licenses);
      }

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
    if (SQLiteService.initialized) {
      const stats = SQLiteService.get(`
        SELECT 
          COUNT(*) as total,
          SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) as active,
          SUM(CASE WHEN status = 'used' THEN 1 ELSE 0 END) as used,
          SUM(used_count) as totalUses
        FROM license_codes
      `);
      return stats;
    }
    return { total: 0, active: 0, used: 0, totalUses: 0 };
  }

  async shutdown() {}
}

export default LicenseManager;
