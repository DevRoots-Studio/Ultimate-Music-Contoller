/**
 * Token Manager
 * Handles all bot token-related operations for the Main Controller
 * Updated for Multi-Bot Subscription System and SQLite Stock Management
 */

import DatabaseService from "../../shared/database/DatabaseService.js";
import SQLiteService from "../../shared/database/SQLiteService.js";
import SecretManager from "../../shared/security/SecretManager.js";
import logger from "../../shared/utils/logger.js";

export class TokenManager {
  constructor(mainController) {
    this.mainController = mainController;
  }

  /**
   * Initialize token manager
   */
  async initialize() {
    logger.info("Initializing Token Manager...", "TokenManager");
    await this._ensureEncryptedStorage();
    await this._importAndScrubLegacyJsonTokens();
    logger.success("Token Manager initialized", "TokenManager");
  }

  /**
   * Get token for a bot
   * @param {string} botId - Bot client ID
   * @returns {Promise<string|null>} Token or null
   */
  async getToken(botId) {
    try {
      const entry = this._getTokenRecord("used_by_bot_id = ?", [botId]);
      return entry ? this._readStoredToken(entry) : null;
    } catch (error) {
      logger.error(
        `Failed to get token for bot ${botId}`,
        "TokenManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Find a botId by its token value
   * @param {string} token - The token to search for
   */
  async getTokenByValue(token) {
    try {
      const entry = SQLiteService.get(
        "SELECT used_by_bot_id as botId FROM tokens WHERE token_fingerprint = ?",
        [this._createFingerprint(token)],
      );
      return entry?.botId || null;
    } catch (error) {
      logger.error("Failed to find bot by token", "TokenManager", error);
      return null;
    }
  }

  /**
   * Update token for a bot
   * @param {string} botId - Bot client ID
   * @param {string} token - New token
   * @returns {Promise<void>}
   */
  async updateToken(botId, token) {
    try {
      const payload = this._buildEncryptedTokenPayload(token);
      const updated = SQLiteService.run(
        `UPDATE tokens
         SET token = '[REDACTED]',
             encrypted_token = ?,
             token_key_version = ?,
             token_fingerprint = ?,
             encrypted_at = datetime('now'),
             last_validated_at = datetime('now')
         WHERE used_by_bot_id = ?`,
        [
          payload.encryptedToken,
          payload.tokenKeyVersion,
          payload.tokenFingerprint,
          botId,
        ],
      );

      if (updated.changes === 0) {
        throw new Error(`No token record found for bot ${botId}`);
      }

      logger.success(`Token updated for bot ${botId}`, "TokenManager");
    } catch (error) {
      logger.error(
        `Failed to update token for bot ${botId}`,
        "TokenManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Add or update token for a bot
   * @param {string} botId - Bot client ID
   * @param {string} token - Token
   * @param {string} serverId - Server ID
   * @returns {Promise<void>}
   */
  async setToken(botId, token, serverId) {
    try {
      const subscriptionId = await this._getSubscriptionIdForBot(botId);
      const payload = this._buildEncryptedTokenPayload(token);

      SQLiteService.run(
        `INSERT INTO tokens (
            client_id,
            token,
            encrypted_token,
            token_key_version,
            token_fingerprint,
            is_used,
            is_valid,
            status,
            used_by_bot_id,
            subscription_id,
            encrypted_at,
            added_at,
            added_by
          )
         VALUES (?, '[REDACTED]', ?, ?, ?, 1, 1, 'assigned', ?, ?, datetime('now'), datetime('now'), 'SYSTEM')
         ON CONFLICT(client_id) DO UPDATE SET
           token = '[REDACTED]',
           encrypted_token = excluded.encrypted_token,
           token_key_version = excluded.token_key_version,
           token_fingerprint = excluded.token_fingerprint,
           is_used = 1,
           is_valid = 1,
           status = 'assigned',
           used_by_bot_id = excluded.used_by_bot_id,
           subscription_id = COALESCE(excluded.subscription_id, tokens.subscription_id),
           encrypted_at = datetime('now'),
           last_validated_at = datetime('now')`,
        [
          botId,
          payload.encryptedToken,
          payload.tokenKeyVersion,
          payload.tokenFingerprint,
          botId,
          subscriptionId,
        ],
      );

      logger.success(`Token set for bot ${botId}`, "TokenManager");
    } catch (error) {
      logger.error(
        `Failed to set token for bot ${botId}`,
        "TokenManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Add a token to the stock pool
   * @param {string} clientId - Bot client ID
   * @param {string} token - Bot token
   * @param {string} addedBy - ID of user who added the token
   * @param {string} [notes] - Optional notes
   */
  async addTokenToStock(clientId, token, addedBy, notes = null) {
    if (!SQLiteService.initialized) {
      throw new Error("SQLiteService not initialized. Cannot manage stock.");
    }

    try {
      const payload = this._buildEncryptedTokenPayload(token);
      SQLiteService.run(
        `INSERT INTO tokens (
            client_id,
            token,
            encrypted_token,
            token_key_version,
            token_fingerprint,
            is_used,
            is_valid,
            status,
            encrypted_at,
            added_at,
            added_by,
            notes
          )
         VALUES (?, '[REDACTED]', ?, ?, ?, 0, 1, 'available', datetime('now'), datetime('now'), ?, ?)
         ON CONFLICT(client_id) DO UPDATE SET 
           token = '[REDACTED]',
           encrypted_token = excluded.encrypted_token,
           token_key_version = excluded.token_key_version,
           token_fingerprint = excluded.token_fingerprint,
           is_used = 0,
           is_valid = 1,
           status = 'available',
           notes = excluded.notes,
           encrypted_at = datetime('now'),
           last_validated_at = datetime('now')`,
        [
          clientId,
          payload.encryptedToken,
          payload.tokenKeyVersion,
          payload.tokenFingerprint,
          addedBy,
          notes,
        ],
      );

      logger.success(`Token ${clientId} added to stock pool`, "TokenManager");
    } catch (error) {
      logger.error(
        `Failed to add token ${clientId} to stock`,
        "TokenManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Get an available token from the stock
   * @returns {Promise<Object|null>} Token object or null
   */
  async getAvailableToken() {
    if (!SQLiteService.initialized) {
      throw new Error("SQLiteService not initialized.");
    }

    return SQLiteService.get(
      `SELECT id, client_id, is_used, is_valid, status, used_by_bot_id,
              subscription_id, added_at, added_by, notes, last_validated_at
       FROM tokens
       WHERE status = 'available'
       LIMIT 1`,
    );
  }

  /**
   * Mark a token as used and assign it to a bot
   * @param {number|string} tokenIdOrClientId
   * @param {string} botId
   */
  async assignTokenToBot(tokenIdOrClientId, botId) {
    if (!SQLiteService.initialized) {
      throw new Error("SQLiteService not initialized.");
    }

    try {
      // Resolve subscription for this bot (if any) so we can store subscription_id alongside assignment
      let subscriptionId = null;
      try {
        subscriptionId =
          await this.mainController.subscriptionManager.getSubscriptionIdByBotId(
            botId,
          );
      } catch {
        subscriptionId = null;
      }

      const sql =
        typeof tokenIdOrClientId === "number"
          ? "UPDATE tokens SET is_used = 1, is_valid = 1, status = 'assigned', used_by_bot_id = ?, subscription_id = COALESCE(?, subscription_id), last_validated_at = datetime('now') WHERE id = ?"
          : "UPDATE tokens SET is_used = 1, is_valid = 1, status = 'assigned', used_by_bot_id = ?, subscription_id = COALESCE(?, subscription_id), last_validated_at = datetime('now') WHERE client_id = ?";

      SQLiteService.run(sql, [botId, subscriptionId, tokenIdOrClientId]);
      logger.success(`Token assigned to bot ${botId}`, "TokenManager");
    } catch (error) {
      logger.error(
        `Failed to assign token to bot ${botId}`,
        "TokenManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Mark a token as unused (e.g. when bot is deleted)
   * @param {string} botId
   */
  async releaseTokenFromBot(botId) {
    if (!SQLiteService.initialized) {
      throw new Error("SQLiteService not initialized.");
    }

    try {
      SQLiteService.run(
        "UPDATE tokens SET is_used = 0, is_valid = 1, status = 'available', used_by_bot_id = NULL, subscription_id = NULL WHERE used_by_bot_id = ?",
        [botId],
      );
      logger.success(`Token released from bot ${botId}`, "TokenManager");
    } catch (error) {
      logger.error(
        `Failed to release token from bot ${botId}`,
        "TokenManager",
        error,
      );
      throw error;
    }
  }

  /**
   * Get current stock status
   * @returns {Promise<Object>} Status object
   */
  async getStockStatus() {
    if (!SQLiteService.initialized) return { total: 0, available: 0, used: 0 };

    const stats = SQLiteService.all(
      "SELECT status, COUNT(*) as count FROM tokens GROUP BY status",
    );

    const result = { total: 0, available: 0, used: 0 };
    stats.forEach((s) => {
      const status = s.status || "available";
      if (status === "available") result.available += s.count;
      if (status === "assigned") result.used += s.count;
      result.total += s.count;
    });

    return result;
  }

  async getTokensForHealthCheck() {
    if (!SQLiteService.initialized) return [];

    const rows = SQLiteService.all(
      `SELECT id, client_id, used_by_bot_id, encrypted_token, token_key_version, token
       FROM tokens
       WHERE is_valid = 1`,
    );

    return rows.map((row) => ({
      id: row.id,
      clientId: row.client_id,
      usedByBotId: row.used_by_bot_id,
      token: this._readStoredToken(row),
    }));
  }

  /**
   * Development/diagnostic helper to check basic token invariants.
   * Can be wired to an owner-only command or used from scripts.
   */
  async assertInvariants() {
    if (!SQLiteService.initialized) {
      return { ok: true, issues: [] };
    }

    const issues = [];

    // Tokens marked assigned but missing bot or subscription
    const assignedWithMissingLinks = SQLiteService.all(
      `SELECT t.id, t.client_id, t.used_by_bot_id, t.subscription_id
       FROM tokens t
       WHERE t.status = 'assigned'
         AND (t.used_by_bot_id IS NULL
              OR NOT EXISTS (SELECT 1 FROM bots b WHERE b.bot_id = t.used_by_bot_id)
              OR t.subscription_id IS NULL
              OR NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.id = t.subscription_id))`,
    );
    if (assignedWithMissingLinks.length > 0) {
      issues.push({
        type: "ASSIGNED_TOKEN_WITHOUT_VALID_LINKS",
        count: assignedWithMissingLinks.length,
        samples: assignedWithMissingLinks.slice(0, 5),
      });
    }

    // Tokens with subscription_id but no used_by_bot_id
    const subWithoutBot = SQLiteService.all(
      `SELECT id, client_id, used_by_bot_id, subscription_id
       FROM tokens
       WHERE subscription_id IS NOT NULL AND used_by_bot_id IS NULL`,
    );
    if (subWithoutBot.length > 0) {
      issues.push({
        type: "TOKEN_WITH_SUBSCRIPTION_BUT_NO_BOT",
        count: subWithoutBot.length,
        samples: subWithoutBot.slice(0, 5),
      });
    }

    return { ok: issues.length === 0, issues };
  }

  /**
   * Migrate all data from one bot ID to another (Subscription, Profile, Token)
   * @param {string} oldBotId
   * @param {string} newBotId
   * @param {string} [newToken] - If specified, update the token as well
   */
  async migrateBotData(oldBotId, newBotId, newToken = null) {
    try {
      logger.info(`Migrating data: ${oldBotId} -> ${newBotId}`, "TokenManager");

      // SQLite Migration (Phase 1-4)
      if (SQLiteService.initialized) {
        SQLiteService.transaction(() => {
          // Update bot ID in bots table
          SQLiteService.run("UPDATE bots SET bot_id = ? WHERE bot_id = ?", [
            newBotId,
            oldBotId,
          ]);

          // Update bot ID in bot_profiles table
          SQLiteService.run(
            "UPDATE bot_profiles SET bot_id = ? WHERE bot_id = ?",
            [newBotId, oldBotId],
          );

          // Update used_by_bot_id in tokens table
          SQLiteService.run(
            "UPDATE tokens SET used_by_bot_id = ? WHERE used_by_bot_id = ?",
            [newBotId, oldBotId],
          );

          if (newToken) {
            const payload = this._buildEncryptedTokenPayload(newToken);
            SQLiteService.run(
              `UPDATE tokens
               SET token = '[REDACTED]',
                   encrypted_token = ?,
                   token_key_version = ?,
                   token_fingerprint = ?,
                   encrypted_at = datetime('now'),
                   last_validated_at = datetime('now')
               WHERE used_by_bot_id = ?`,
              [
                payload.encryptedToken,
                payload.tokenKeyVersion,
                payload.tokenFingerprint,
                newBotId,
              ],
            );
          }
        });
      }

      // JSON Migration (Backward Compatibility)
      const subscriptions =
        (await DatabaseService.get("subscriptions", "list")) || [];
      const subIndex = subscriptions.findIndex((s) => s.botId === oldBotId);
      if (subIndex !== -1) {
        const oldSub = subscriptions[subIndex];
        const newSubIndex = subscriptions.findIndex(
          (s) => s.botId === newBotId,
        );
        const migratedSub = {
          ...oldSub,
          botId: newBotId,
          updatedAt: new Date().toISOString(),
        };
        if (newSubIndex !== -1) {
          subscriptions[newSubIndex] = {
            ...migratedSub,
            id: subscriptions[newSubIndex].id,
          };
          subscriptions.splice(subIndex, 1);
        } else {
          subscriptions[subIndex] = migratedSub;
        }
        await DatabaseService.set("subscriptions", "list", subscriptions);
      }

      const profiles =
        (await DatabaseService.get("subscriptions", "botProfiles")) || {};
      if (profiles[oldBotId]) {
        profiles[newBotId] = { ...profiles[oldBotId], botId: newBotId };
        delete profiles[oldBotId];
        await DatabaseService.set("subscriptions", "botProfiles", profiles);
      }

      if (newToken) {
        await this.setToken(newBotId, newToken);
      }

      logger.success(
        `Successfully migrated all data to ${newBotId}`,
        "TokenManager",
      );
    } catch (error) {
      logger.error("Migration failed", "TokenManager", error);
      throw error;
    }
  }

  _getTokenRecord(whereClause, params) {
    if (!SQLiteService.initialized) {
      throw new Error("SQLiteService not initialized.");
    }

    return SQLiteService.get(
      `SELECT id, client_id, token, encrypted_token, token_key_version, token_fingerprint
       FROM tokens
       WHERE ${whereClause}`,
      params,
    );
  }

  _readStoredToken(tokenRow) {
    if (!tokenRow) return null;

    if (tokenRow.encrypted_token && tokenRow.token_key_version) {
      return SecretManager.decryptTokenSecret(
        tokenRow.encrypted_token,
        tokenRow.token_key_version,
      );
    }

    if (
      typeof tokenRow.token === "string" &&
      tokenRow.token.trim() !== "" &&
      tokenRow.token !== "[REDACTED]"
    ) {
      return tokenRow.token;
    }

    return null;
  }

  _buildEncryptedTokenPayload(token) {
    if (typeof token !== "string" || token.trim() === "") {
      throw new Error("Token cannot be empty");
    }

    return SecretManager.buildTokenSecretPayload(token.trim());
  }

  _createFingerprint(token) {
    return SecretManager.createFingerprint(String(token).trim());
  }

  async _getSubscriptionIdForBot(botId) {
    const row = SQLiteService.get(
      "SELECT subscription_id FROM bots WHERE bot_id = ?",
      [botId],
    );
    return row?.subscription_id || null;
  }

  async _ensureEncryptedStorage() {
    if (!SQLiteService.initialized || !SQLiteService.tableExists("tokens")) {
      return;
    }

    const columns = new Set(
      SQLiteService.getTableSchema("tokens").map((column) => column.name),
    );
    if (
      !columns.has("encrypted_token") ||
      !columns.has("token_key_version") ||
      !columns.has("token_fingerprint")
    ) {
      throw new Error(
        "Encrypted token storage migration is missing from the current database",
      );
    }

    const rows = SQLiteService.all(
      `SELECT id, client_id, token, encrypted_token, token_key_version, token_fingerprint
       FROM tokens`,
    );
    if (rows.length === 0) return;

    let scrubbedRows = 0;
    let migratedRows = 0;
    let rotatedRows = 0;
    const currentVersion = SecretManager.getCurrentTokenKeyVersion();

    for (const row of rows) {
      const storedToken = this._readStoredToken(row);
      if (!storedToken) {
        throw new Error(
          `Token ${row.client_id} has no recoverable encrypted secret payload`,
        );
      }

      const payload = this._buildEncryptedTokenPayload(storedToken);
      const needsEncryptionBackfill =
        !row.encrypted_token || !row.token_key_version || !row.token_fingerprint;
      const needsRotation = row.token_key_version !== currentVersion;
      const needsScrub = row.token !== "[REDACTED]";

      if (!needsEncryptionBackfill && !needsRotation && !needsScrub) {
        continue;
      }

      SQLiteService.run(
        `UPDATE tokens
         SET token = '[REDACTED]',
             encrypted_token = ?,
             token_key_version = ?,
             token_fingerprint = ?,
             encrypted_at = datetime('now')
         WHERE id = ?`,
        [
          payload.encryptedToken,
          payload.tokenKeyVersion,
          payload.tokenFingerprint,
          row.id,
        ],
      );

      if (needsEncryptionBackfill) migratedRows++;
      if (needsRotation) rotatedRows++;
      if (needsScrub) scrubbedRows++;
    }

    if (migratedRows > 0 || rotatedRows > 0 || scrubbedRows > 0) {
      logger.warn(
        `Encrypted token storage enforced (migrated=${migratedRows}, rotated=${rotatedRows}, scrubbed=${scrubbedRows})`,
        "TokenManager",
      );
    }
  }

  async _importAndScrubLegacyJsonTokens() {
    const legacyTokens = (await DatabaseService.get("tokens", "list")) || [];
    if (!Array.isArray(legacyTokens) || legacyTokens.length === 0) {
      return;
    }

    let importedCount = 0;
    let scrubRequired = false;

    for (const legacyToken of legacyTokens) {
      if (
        typeof legacyToken?.token !== "string" ||
        legacyToken.token.trim() === ""
      ) {
        continue;
      }

      scrubRequired = true;

      const botId = legacyToken.botId || legacyToken.clientId;
      const clientId = this._extractClientId(legacyToken.token, botId);
      const subscriptionId = botId
        ? await this._getSubscriptionIdForBot(botId)
        : null;
      const payload = this._buildEncryptedTokenPayload(legacyToken.token);

      SQLiteService.run(
        `INSERT INTO tokens (
            client_id,
            token,
            encrypted_token,
            token_key_version,
            token_fingerprint,
            is_used,
            is_valid,
            status,
            used_by_bot_id,
            subscription_id,
            encrypted_at,
            added_at,
            added_by,
            notes
          )
         VALUES (?, '[REDACTED]', ?, ?, ?, ?, 1, ?, ?, ?, datetime('now'), datetime('now'), 'LEGACY_JSON_IMPORT', ?)
         ON CONFLICT(client_id) DO UPDATE SET
           token = '[REDACTED]',
           encrypted_token = excluded.encrypted_token,
           token_key_version = excluded.token_key_version,
           token_fingerprint = excluded.token_fingerprint,
           is_used = excluded.is_used,
           is_valid = 1,
           status = excluded.status,
           used_by_bot_id = excluded.used_by_bot_id,
           subscription_id = COALESCE(excluded.subscription_id, tokens.subscription_id),
           encrypted_at = datetime('now'),
           notes = COALESCE(tokens.notes, excluded.notes),
           last_validated_at = datetime('now')`,
        [
          clientId,
          payload.encryptedToken,
          payload.tokenKeyVersion,
          payload.tokenFingerprint,
          botId ? 1 : 0,
          botId ? "assigned" : "available",
          botId || null,
          subscriptionId,
          legacyToken.serverId || null,
        ],
      );
      importedCount++;
    }

    if (scrubRequired) {
      await DatabaseService.set("tokens", "list", []);
      logger.warn(
        `Imported and scrubbed ${importedCount} legacy JSON token records`,
        "TokenManager",
      );
    }
  }

  _extractClientId(token, fallbackClientId = null) {
    try {
      const [encodedClientId] = String(token).split(".");
      const clientId = Buffer.from(encodedClientId, "base64").toString();
      if (/^\d+$/.test(clientId)) {
        return clientId;
      }
    } catch {
      // Fall through to fallback below.
    }

    if (fallbackClientId && /^\d+$/.test(String(fallbackClientId))) {
      return String(fallbackClientId);
    }

    throw new Error("Unable to resolve client ID for legacy token import");
  }
}

export default TokenManager;
