/**
 * Migration Service
 * Handles data migration from legacy JSON (st.db) to new SQLite system
 * Updated to fix transaction issues and schema mismatches
 */

import DatabaseService from "../../shared/database/DatabaseService.js";
import SQLiteService from "../../shared/database/SQLiteService.js";
import SecretManager from "../../shared/security/SecretManager.js";
import logger from "../../shared/utils/logger.js";
import { SUBSCRIPTION_STATUS } from "../../shared/utils/constants.js";

class MigrationService {
  constructor(mainController) {
    this.mainController = mainController;
  }

  /**
   * Run full data migration
   */
  async runMigration() {
    if (!SQLiteService.initialized) {
      throw new Error("SQLiteService must be initialized before migration.");
    }

    logger.info(
      "Starting Full Data Migration (JSON -> SQLite)...",
      "MigrationService",
    );

    try {
      // better-sqlite3 transactions are synchronous and cannot contain 'await'.
      // For migration, we'll run steps sequentially.

      // 1. Migrate Subscriptions
      await this.migrateSubscriptions();

      // 2. Migrate License Codes
      await this.migrateLicenseCodes();

      // 3. Migrate Config
      await this.migrateConfig();

      logger.success(
        "Full Data Migration completed successfully!",
        "MigrationService",
      );
      return { success: true };
    } catch (error) {
      logger.error("Migration failed", "MigrationService", error);
      throw error;
    }
  }

  /**
   * Migrate Subscriptions
   */
  async migrateSubscriptions() {
    const jsonSubs = (await DatabaseService.get("subscriptions", "list")) || [];
    const jsonProfiles =
      (await DatabaseService.get("subscriptions", "botProfiles")) || {};
    const jsonTokens = (await DatabaseService.get("tokens", "list")) || [];

    logger.info(
      `Migrating ${jsonSubs.length} subscriptions...`,
      "MigrationService",
    );

    for (const sub of jsonSubs) {
      const subId = sub.id || `sub_migrated_${sub.botId}`;
      const profile = jsonProfiles[sub.botId] || {};

      // Create Subscription Record
      // Added 'prefix' column which exists in 'subscriptions' table
      SQLiteService.run(
        `INSERT OR IGNORE INTO subscriptions (id, owner_id, server_id, max_bots, start_date, end_date, duration, status, prefix, created_at, updated_at)
         VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?)`,
        [
          subId,
          sub.ownerId,
          sub.serverId,
          sub.startDate || new Date().toISOString(),
          sub.endDate,
          sub.duration || "legacy",
          sub.status || SUBSCRIPTION_STATUS.ACTIVE,
          sub.prefix || profile.prefix || "",
          sub.createdAt || new Date().toISOString(),
          sub.updatedAt || new Date().toISOString(),
        ],
      );

      // Create Bot Record
      SQLiteService.run(
        "INSERT OR IGNORE INTO bots (bot_id, subscription_id, server_id, created_at, updated_at) VALUES (?, ?, ?, datetime('now'), datetime('now'))",
        [sub.botId, subId, sub.serverId],
      );

      // Create Profile Record (Include all columns now supported by the schema)
      SQLiteService.run(
        `INSERT OR IGNORE INTO bot_profiles (
          bot_id, name, avatar_url, banner_url, status_text, 
          activity, perm_channel_id, temp_channel_id, 
          control_panel_image_url, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          sub.botId,
          profile.name || "Music Bot",
          profile.avatarUrl || null,
          profile.bannerUrl || null,
          profile.statusText || null,
          profile.activity || null,
          profile.permChannelId || null,
          profile.tempChannelId || null,
          profile.controlPanelImageUrl || null,
          profile.createdAt || new Date().toISOString(),
          profile.updatedAt || new Date().toISOString(),
        ],
      );

      // Migrate Token
      const tokenEntry = jsonTokens.find((t) => t.botId === sub.botId);
      if (tokenEntry) {
        const encryptedTokenPayload = SecretManager.buildTokenSecretPayload(
          tokenEntry.token,
        );

        // Extract client ID from token if missing
        let clientId = sub.botId;
        try {
          const parts = tokenEntry.token.split(".");
          if (parts.length === 3) {
            clientId = Buffer.from(parts[0], "base64").toString();
          }
        } catch (e) {
          logger.debug(
            `Failed to decode clientId from token for ${sub.botId}: ${e.message}`,
            "MigrationService",
          );
        }

        SQLiteService.run(
          `INSERT OR IGNORE INTO tokens (
             client_id,
             token,
             encrypted_token,
             token_key_version,
             token_fingerprint,
             is_used,
             used_by_bot_id,
             status,
             encrypted_at,
             added_at,
             added_by
          )
           VALUES (?, '[REDACTED]', ?, ?, ?, 1, ?, 'assigned', datetime('now'), datetime('now'), 'MIGRATION')`,
          [
            clientId,
            encryptedTokenPayload.encryptedToken,
            encryptedTokenPayload.tokenKeyVersion,
            encryptedTokenPayload.tokenFingerprint,
            sub.botId,
          ],
        );
      }
    }
  }

  /**
   * Migrate License Codes
   */
  async migrateLicenseCodes() {
    const jsonCodes = (await DatabaseService.get("codes", "list")) || [];
    logger.info(
      `Migrating ${jsonCodes.length} license codes...`,
      "MigrationService",
    );

    for (const code of jsonCodes) {
      SQLiteService.run(
        `INSERT OR IGNORE INTO license_codes (code, duration, max_uses, used_count, note, status, created_at, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          code.code,
          code.duration,
          code.maxUses || 1,
          code.usedCount || 0,
          code.note || "",
          code.status || "active",
          code.createdAt || new Date().toISOString(),
          code.createdBy || "System",
        ],
      );
    }
  }

  /**
   * Migrate Global Config
   */
  async migrateConfig() {
    try {
      const configItems = await DatabaseService.all("config");
      logger.info("Migrating configuration...", "MigrationService");

      if (Array.isArray(configItems)) {
        for (const item of configItems) {
          if (typeof item.data === "object" && item.data !== null) continue;
          SQLiteService.run(
            "INSERT OR REPLACE INTO config (key, value, updated_at) VALUES (?, ?, datetime('now'))",
            [item.ID, String(item.data)],
          );
        }
      } else if (typeof configItems === "object" && configItems !== null) {
        for (const [key, value] of Object.entries(configItems)) {
          if (typeof value === "object" && value !== null) continue;
          SQLiteService.run(
            "INSERT OR REPLACE INTO config (key, value, updated_at) VALUES (?, ?, datetime('now'))",
            [key, String(value)],
          );
        }
      }
    } catch (error) {
      logger.error("Failed to migrate config", "MigrationService", error);
    }
  }
}

export default MigrationService;
