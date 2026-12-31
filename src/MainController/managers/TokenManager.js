/**
 * Token Manager
 * Handles all bot token-related operations for the Main Controller
 * Updated for Multi-Bot Subscription System and SQLite Stock Management
 */

import SQLiteService from "../../shared/database/SQLiteService.js";
import SecretManager from "../../shared/security/SecretManager.js";
import logger from "../../shared/utils/logger.js";
import TokenRepository from "../../shared/database/repositories/TokenRepository.js";

export class TokenManager {
  constructor(mainController) {
    this.mainController = mainController;
    this.tokenRepository = new TokenRepository();
  }

  /**
   * Initialize token manager
   */
  async initialize() {
    logger.info("Initializing Token Manager...", "TokenManager");
    await this._ensureEncryptedStorage();
    await this.mainController.integrityService?.repairTokenStateDrift();
    logger.success("Token Manager initialized", "TokenManager");
  }

  /**
   * Get token for a bot
   * @param {string} botId - Bot client ID
   * @returns {Promise<string|null>} Token or null
   */
  async getToken(botId) {
    try {
      const entry = this.tokenRepository.findByAssignedBotId(botId);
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
      const entry = this.tokenRepository.findAssignedBotIdByFingerprint(
        this._createFingerprint(token),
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
      const updated = this.tokenRepository.updateEncryptedTokenForAssignedBot(
        botId,
        payload,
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

      this.tokenRepository.upsertAssignedToken({
        clientId: botId,
        payload,
        botId,
        subscriptionId,
      });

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
      this.tokenRepository.upsertAvailableToken({
        clientId,
        payload,
        addedBy,
        notes,
      });
      await this._auditTokenAction("Token Added To Stock", addedBy, {
        clientId,
        notes,
        nextState: "available",
      });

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

  async replaceStockToken(clientId, token, actorUserId) {
    if (!SQLiteService.initialized) {
      throw new Error("SQLiteService not initialized. Cannot manage stock.");
    }

    try {
      const existing = this.tokenRepository.findByClientId(clientId);
      if (!existing) {
        throw new Error(`Token ${clientId} was not found in stock.`);
      }

      const payload = this._buildEncryptedTokenPayload(token);
      this.tokenRepository.replaceEncryptedPayloadById(existing.id, payload);
      this.tokenRepository.markValidatedById(existing.id);
      await this._auditTokenAction("Token Secret Replaced", actorUserId, {
        clientId,
        previousState: existing.status,
        nextState: existing.status,
      });

      logger.success(`Token ${clientId} secret replaced`, "TokenManager");
      return this.tokenRepository.findByClientId(clientId);
    } catch (error) {
      logger.error(
        `Failed to replace token secret for ${clientId}`,
        "TokenManager",
        error,
      );
      throw error;
    }
  }

  async setTokenState(clientId, requestedState, actorUserId) {
    if (!SQLiteService.initialized) {
      throw new Error("SQLiteService not initialized. Cannot manage stock.");
    }

    try {
      const existing = this.tokenRepository.findByClientId(clientId);
      if (!existing) {
        throw new Error(`Token ${clientId} was not found in stock.`);
      }

      const normalizedRequested = String(requestedState || "").toLowerCase();
      const isAssigned =
        existing.is_used === 1 || Boolean(existing.used_by_bot_id);
      let nextState = normalizedRequested;

      if (normalizedRequested === "active") {
        nextState = isAssigned ? "assigned" : "available";
      }

      if (
        normalizedRequested === "revoked" &&
        !this.tokenRepository._isV2Schema()
      ) {
        nextState = "disabled";
      }

      if (
        !["available", "assigned", "broken", "disabled", "revoked"].includes(
          nextState,
        )
      ) {
        throw new Error(`Unsupported token state: ${requestedState}`);
      }

      if (
        isAssigned &&
        ["broken", "disabled", "available", "revoked"].includes(nextState)
      ) {
        throw new Error(
          "Assigned tokens cannot change to the requested state until they are re-bound or released.",
        );
      }

      this.tokenRepository.setStateByClientId(clientId, nextState);
      await this._auditTokenAction("Token State Updated", actorUserId, {
        clientId,
        previousState: existing.status,
        requestedState: normalizedRequested,
        nextState,
      });

      logger.success(
        `Token ${clientId} state updated to ${nextState}`,
        "TokenManager",
      );
      return this.tokenRepository.findByClientId(clientId);
    } catch (error) {
      logger.error(
        `Failed to update token state for ${clientId}`,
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

    return this.tokenRepository.findAvailableToken();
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

      this.tokenRepository.assignTokenToBot({
        tokenIdOrClientId,
        botId,
        subscriptionId,
      });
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
      this.tokenRepository.releaseAssignedToken(botId);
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

    const stats = this.tokenRepository.getStatusCounts();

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

    const rows = this.tokenRepository.listHealthCheckRows();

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
    if (!this.mainController.integrityService?.runAllChecks) {
      return { ok: true, issues: [] };
    }

    return this.mainController.integrityService.runAllChecks();
  }

  async getPoolHealth() {
    const stock = await this.getStockStatus();
    const stateCounts = this.tokenRepository.getStatusCounts();
    const integrity = await this.assertInvariants();

    return {
      stock,
      stateCounts,
      integrity,
    };
  }

  async shutdown() {
    logger.info("Token Manager shutdown complete", "TokenManager");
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
        const payload = newToken
          ? this._buildEncryptedTokenPayload(newToken)
          : null;
        this.tokenRepository.migrateBotIdentity({
          oldBotId,
          newBotId,
          payload,
        });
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

    if (whereClause === "used_by_bot_id = ?" && params?.length === 1) {
      return this.tokenRepository.findByAssignedBotId(params[0]);
    }

    throw new Error(`Unsupported token lookup clause: ${whereClause}`);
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
    return this.tokenRepository.findSubscriptionIdByBotId(botId);
  }

  async _auditTokenAction(action, actorUserId, details = {}) {
    if (!this.mainController.auditManager?.log) {
      return;
    }

    await this.mainController.auditManager.log({
      category: "high",
      action,
      userId: actorUserId || null,
      details,
    });
  }

  async _ensureEncryptedStorage() {
    if (!SQLiteService.initialized || !SQLiteService.tableExists("tokens")) {
      return;
    }

    const columns = new Set(
      SQLiteService.getTableSchema("tokens").map((column) => column.name),
    );
    const hasLegacyEncryptedColumns =
      columns.has("encrypted_token") &&
      columns.has("token_key_version") &&
      columns.has("token_fingerprint");
    const hasV2EncryptedColumns =
      columns.has("secret_ciphertext") &&
      columns.has("secret_iv") &&
      columns.has("secret_auth_tag") &&
      columns.has("key_version") &&
      columns.has("secret_fingerprint");

    if (!hasLegacyEncryptedColumns && !hasV2EncryptedColumns) {
      throw new Error(
        "Encrypted token storage migration is missing from the current database",
      );
    }

    const rows = this.tokenRepository.listTokenStorageRows();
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
        !row.encrypted_token ||
        !row.token_key_version ||
        !row.token_fingerprint;
      const needsRotation = row.token_key_version !== currentVersion;
      const needsScrub = row.token !== "[REDACTED]";

      if (!needsEncryptionBackfill && !needsRotation && !needsScrub) {
        continue;
      }

      this.tokenRepository.replaceEncryptedPayloadById(row.id, payload);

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

  /**
   * Shutdown the token manager gracefully
   */
  async shutdown() {
    logger.info("Shutting down Token Manager...", "TokenManager");
    // No persistent background processes currently owned by TokenManager.
    // This method exists to support graceful shutdown sequencing.
    return;
  }
}

export default TokenManager;
