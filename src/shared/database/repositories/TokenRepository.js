import SQLiteService from "../SQLiteService.js";

export class TokenRepository {
  findByAssignedBotId(botId) {
    if (this._isV2Schema()) {
      return (
        SQLiteService.get(
          `SELECT
            t.id,
            t.client_id,
            '[REDACTED]' AS token,
            ${this._envelopeExpr("t")} AS encrypted_token,
            ${this._keyVersionExpr("t")} AS token_key_version,
            t.secret_fingerprint AS token_fingerprint,
            t.state AS status,
            1 AS is_valid,
            b.discord_client_id AS used_by_bot_id,
            b.subscription_id AS subscription_id
           FROM tokens t
           JOIN bots b ON b.token_id = t.id
           WHERE b.discord_client_id = ?
              OR b.id = ?`,
          [botId, botId],
        ) || null
      );
    }

    return (
      SQLiteService.get(
        `SELECT
          id,
          client_id,
          token,
          encrypted_token,
          token_key_version,
          token_fingerprint,
          status,
          is_valid,
          used_by_bot_id,
          subscription_id
         FROM tokens
         WHERE used_by_bot_id = ?`,
        [botId],
      ) || null
    );
  }

  findAssignedBotIdByFingerprint(fingerprint) {
    if (this._isV2Schema()) {
      return (
        SQLiteService.get(
          `SELECT b.discord_client_id AS botId
           FROM tokens t
           JOIN bots b ON b.token_id = t.id
           WHERE t.secret_fingerprint = ?`,
          [fingerprint],
        ) || null
      );
    }

    return (
      SQLiteService.get(
        "SELECT used_by_bot_id as botId FROM tokens WHERE token_fingerprint = ?",
        [fingerprint],
      ) || null
    );
  }

  updateEncryptedTokenForAssignedBot(botId, payload) {
    if (this._isV2Schema()) {
      const botRow = this._resolveBotRow(botId);
      if (!botRow?.token_id) {
        return { changes: 0 };
      }

      const envelope = this._splitEncryptedEnvelope(payload.encryptedToken);
      return SQLiteService.run(
        `UPDATE tokens
         SET client_id = ?,
             secret_ciphertext = ?,
             secret_iv = ?,
             secret_auth_tag = ?,
             key_version = ?,
             secret_fingerprint = ?,
             state = 'assigned',
             last_validated_at = datetime('now')
         WHERE id = ?`,
        [
          botRow.discord_client_id,
          envelope.ciphertext,
          envelope.iv,
          envelope.authTag,
          this._normalizeKeyVersion(payload.tokenKeyVersion),
          payload.tokenFingerprint,
          botRow.token_id,
        ],
      );
    }

    return SQLiteService.run(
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
  }

  upsertAssignedToken({ clientId, payload, botId, subscriptionId }) {
    if (this._isV2Schema()) {
      const botRow = this._resolveBotRow(botId);
      if (!botRow?.token_id) {
        throw new Error(`Bot ${botId} is not bound to a token record`);
      }

      const envelope = this._splitEncryptedEnvelope(payload.encryptedToken);
      return SQLiteService.run(
        `UPDATE tokens
         SET client_id = ?,
             secret_ciphertext = ?,
             secret_iv = ?,
             secret_auth_tag = ?,
             key_version = ?,
             secret_fingerprint = ?,
             state = 'assigned',
             last_validated_at = datetime('now')
         WHERE id = ?`,
        [
          clientId,
          envelope.ciphertext,
          envelope.iv,
          envelope.authTag,
          this._normalizeKeyVersion(payload.tokenKeyVersion),
          payload.tokenFingerprint,
          botRow.token_id,
        ],
      );
    }

    return SQLiteService.run(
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
         subscription_id = excluded.subscription_id,
         encrypted_at = datetime('now'),
         last_validated_at = datetime('now')`,
      [
        clientId,
        payload.encryptedToken,
        payload.tokenKeyVersion,
        payload.tokenFingerprint,
        botId,
        subscriptionId,
      ],
    );
  }

  upsertAvailableToken({ clientId, payload, addedBy, notes }) {
    if (this._isV2Schema()) {
      const envelope = this._splitEncryptedEnvelope(payload.encryptedToken);
      return SQLiteService.run(
        `INSERT INTO tokens (
            client_id,
            secret_ciphertext,
            secret_iv,
            secret_auth_tag,
            key_version,
            secret_fingerprint,
            state,
            added_by_user_id,
            added_at,
            last_validated_at,
            notes
          )
         VALUES (?, ?, ?, ?, ?, ?, 'available', ?, datetime('now'), datetime('now'), ?)
         ON CONFLICT(client_id) DO UPDATE SET
           secret_ciphertext = excluded.secret_ciphertext,
           secret_iv = excluded.secret_iv,
           secret_auth_tag = excluded.secret_auth_tag,
           key_version = excluded.key_version,
           secret_fingerprint = excluded.secret_fingerprint,
           state = 'available',
           notes = excluded.notes,
           last_validated_at = datetime('now')`,
        [
          clientId,
          envelope.ciphertext,
          envelope.iv,
          envelope.authTag,
          this._normalizeKeyVersion(payload.tokenKeyVersion),
          payload.tokenFingerprint,
          addedBy,
          notes,
        ],
      );
    }

    return SQLiteService.run(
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
         used_by_bot_id = NULL,
         subscription_id = NULL,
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
  }

  findAvailableToken() {
    if (this._isV2Schema()) {
      return (
        SQLiteService.get(
          `SELECT
            id,
            client_id,
            0 AS is_used,
            1 AS is_valid,
            state AS status,
            NULL AS used_by_bot_id,
            NULL AS subscription_id,
            added_at,
            added_by_user_id AS added_by,
            notes,
            last_validated_at
           FROM tokens
           WHERE state = 'available'
           ORDER BY added_at ASC, id ASC
           LIMIT 1`,
        ) || null
      );
    }

    return (
      SQLiteService.get(
        `SELECT
          id,
          client_id,
          is_used,
          is_valid,
          status,
          used_by_bot_id,
          subscription_id,
          added_at,
          added_by,
          notes,
          last_validated_at
         FROM tokens
         WHERE status = 'available'
         ORDER BY added_at ASC, id ASC
         LIMIT 1`,
      ) || null
    );
  }

  assignTokenToBot({ tokenIdOrClientId, botId, subscriptionId }) {
    if (!this._isV2Schema()) {
      const sql =
        typeof tokenIdOrClientId === "number"
          ? "UPDATE tokens SET is_used = 1, is_valid = 1, status = 'assigned', used_by_bot_id = ?, subscription_id = ?, last_validated_at = datetime('now') WHERE id = ?"
          : "UPDATE tokens SET is_used = 1, is_valid = 1, status = 'assigned', used_by_bot_id = ?, subscription_id = ?, last_validated_at = datetime('now') WHERE client_id = ?";

      return SQLiteService.run(sql, [botId, subscriptionId, tokenIdOrClientId]);
    }

    const botRow = this._resolveBotRow(botId);
    if (!botRow?.id) {
      throw new Error(`Bot ${botId} not found for token assignment`);
    }

    const tokenRow = this._resolveTokenRow(tokenIdOrClientId);
    if (!tokenRow?.id) {
      throw new Error(`Token ${tokenIdOrClientId} not found for assignment`);
    }

    return SQLiteService.transaction(() => {
      if (botRow.token_id && botRow.token_id !== tokenRow.id) {
        SQLiteService.run(
          `UPDATE tokens
           SET state = 'available',
               last_validated_at = datetime('now')
           WHERE id = ?`,
          [botRow.token_id],
        );

        SQLiteService.run(
          `UPDATE bots
           SET token_id = ?,
               updated_at = datetime('now')
           WHERE id = ?`,
          [tokenRow.id, botRow.id],
        );
      }

      return SQLiteService.run(
        `UPDATE tokens
         SET state = 'assigned',
             last_validated_at = datetime('now')
         WHERE id = ?`,
        [tokenRow.id],
      );
    });
  }

  releaseAssignedToken(botId) {
    if (!this._isV2Schema()) {
      return SQLiteService.run(
        "UPDATE tokens SET is_used = 0, is_valid = 1, status = 'available', used_by_bot_id = NULL, subscription_id = NULL WHERE used_by_bot_id = ?",
        [botId],
      );
    }

    const botRow = this._resolveBotRow(botId);
    if (!botRow?.id || !botRow.token_id) {
      return { changes: 0 };
    }

    return SQLiteService.transaction(() => {
      const result = SQLiteService.run(
        `UPDATE tokens
         SET state = 'available',
             last_validated_at = datetime('now')
         WHERE id = ?`,
        [botRow.token_id],
      );
      SQLiteService.run("DELETE FROM bots WHERE id = ?", [botRow.id]);
      return result;
    });
  }

  getStatusCounts() {
    if (this._isV2Schema()) {
      return SQLiteService.all(
        "SELECT state AS status, COUNT(*) as count FROM tokens GROUP BY state",
      );
    }

    return SQLiteService.all(
      "SELECT status, COUNT(*) as count FROM tokens GROUP BY status",
    );
  }

  listHealthCheckRows() {
    if (this._isV2Schema()) {
      return SQLiteService.all(
        `SELECT
          t.id,
          t.client_id,
          b.discord_client_id AS used_by_bot_id,
          ${this._envelopeExpr("t")} AS encrypted_token,
          ${this._keyVersionExpr("t")} AS token_key_version,
          '[REDACTED]' AS token
         FROM tokens t
         LEFT JOIN bots b ON b.token_id = t.id
         WHERE t.state != 'broken'`,
      );
    }

    return SQLiteService.all(
      `SELECT
        id,
        client_id,
        used_by_bot_id,
        encrypted_token,
        token_key_version,
        token
       FROM tokens
       WHERE is_valid = 1`,
    );
  }

  migrateBotIdentity({ oldBotId, newBotId, payload = null }) {
    if (!this._isV2Schema()) {
      return SQLiteService.transaction(() => {
        if (oldBotId === newBotId) {
          return;
        }

        const existingBot = SQLiteService.get(
          "SELECT 1 as ok FROM bots WHERE bot_id = ?",
          [oldBotId],
        );
        if (!existingBot) {
          throw new Error(`Bot ${oldBotId} not found`);
        }

        const replacementBot = SQLiteService.get(
          "SELECT 1 as ok FROM bots WHERE bot_id = ?",
          [newBotId],
        );
        if (replacementBot) {
          throw new Error(`Bot ${newBotId} already exists`);
        }

        const conflictingToken = SQLiteService.get(
          "SELECT 1 as ok FROM tokens WHERE client_id = ?",
          [newBotId],
        );
        if (conflictingToken) {
          throw new Error(`Token row for bot ${newBotId} already exists`);
        }

        SQLiteService.run(
          `INSERT INTO bots (
              bot_id,
              subscription_id,
              token_id,
              created_at,
              updated_at,
              server_id
            )
           SELECT
              ?,
              subscription_id,
              token_id,
              created_at,
              datetime('now'),
              server_id
           FROM bots
           WHERE bot_id = ?`,
          [newBotId, oldBotId],
        );

        SQLiteService.run(
          `INSERT INTO bot_profiles (
              bot_id,
              name,
              avatar_url,
              banner_url,
              status_text,
              activity,
              perm_channel_id,
              temp_channel_id,
              control_panel_image_url,
              created_at,
              updated_at
            )
           SELECT
              ?,
              name,
              avatar_url,
              banner_url,
              status_text,
              activity,
              perm_channel_id,
              temp_channel_id,
              control_panel_image_url,
              created_at,
              datetime('now')
           FROM bot_profiles
           WHERE bot_id = ?`,
          [newBotId, oldBotId],
        );

        SQLiteService.run(
          `UPDATE tokens
           SET client_id = CASE
                 WHEN client_id = ? THEN ?
                 ELSE client_id
               END,
               used_by_bot_id = CASE
                 WHEN used_by_bot_id = ? THEN ?
                 ELSE used_by_bot_id
               END
           WHERE client_id = ?
              OR used_by_bot_id = ?`,
          [oldBotId, newBotId, oldBotId, newBotId, oldBotId, oldBotId],
        );

        if (payload) {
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

        SQLiteService.run("DELETE FROM bots WHERE bot_id = ?", [oldBotId]);
      });
    }

    return SQLiteService.transaction(() => {
      const oldBot = this._resolveBotRow(oldBotId);
      if (!oldBot?.id) {
        throw new Error(`Bot ${oldBotId} not found`);
      }

      const replacementBot = SQLiteService.get(
        `SELECT 1 as ok
         FROM bots
         WHERE discord_client_id = ?
            OR id = ?`,
        [newBotId, newBotId],
      );
      if (replacementBot) {
        throw new Error(`Bot ${newBotId} already exists`);
      }

      const conflictingToken = SQLiteService.get(
        `SELECT 1 as ok
         FROM tokens
         WHERE client_id = ?
           AND id != ?`,
        [newBotId, oldBot.token_id],
      );
      if (conflictingToken) {
        throw new Error(`Token row for bot ${newBotId} already exists`);
      }

      SQLiteService.run(
        `UPDATE bots
         SET discord_client_id = ?,
             updated_at = datetime('now')
         WHERE id = ?`,
        [newBotId, oldBot.id],
      );

      SQLiteService.run(
        `UPDATE tokens
         SET client_id = ?
         WHERE id = ?`,
        [newBotId, oldBot.token_id],
      );

      if (payload) {
        const envelope = this._splitEncryptedEnvelope(payload.encryptedToken);
        SQLiteService.run(
          `UPDATE tokens
           SET secret_ciphertext = ?,
               secret_iv = ?,
               secret_auth_tag = ?,
               key_version = ?,
               secret_fingerprint = ?,
               state = 'assigned',
               last_validated_at = datetime('now')
           WHERE id = ?`,
          [
            envelope.ciphertext,
            envelope.iv,
            envelope.authTag,
            this._normalizeKeyVersion(payload.tokenKeyVersion),
            payload.tokenFingerprint,
            oldBot.token_id,
          ],
        );
      }
    });
  }

  findSubscriptionIdByBotId(botId) {
    if (this._isV2Schema()) {
      const row = SQLiteService.get(
        `SELECT subscription_id
         FROM bots
         WHERE discord_client_id = ?
            OR id = ?`,
        [botId, botId],
      );
      return row?.subscription_id || null;
    }

    const row = SQLiteService.get(
      "SELECT subscription_id FROM bots WHERE bot_id = ?",
      [botId],
    );
    return row?.subscription_id || null;
  }

  listTokenStorageRows() {
    if (this._isV2Schema()) {
      return SQLiteService.all(
        `SELECT
          id,
          client_id,
          '[REDACTED]' AS token,
          ${this._envelopeExpr("tokens")} AS encrypted_token,
          ${this._keyVersionExpr("tokens")} AS token_key_version,
          secret_fingerprint AS token_fingerprint
         FROM tokens`,
      );
    }

    return SQLiteService.all(
      `SELECT
        id,
        client_id,
        token,
        encrypted_token,
        token_key_version,
        token_fingerprint
       FROM tokens`,
    );
  }

  replaceEncryptedPayloadById(id, payload) {
    if (this._isV2Schema()) {
      const envelope = this._splitEncryptedEnvelope(payload.encryptedToken);
      return SQLiteService.run(
        `UPDATE tokens
         SET secret_ciphertext = ?,
             secret_iv = ?,
             secret_auth_tag = ?,
             key_version = ?,
             secret_fingerprint = ?,
             last_validated_at = datetime('now')
         WHERE id = ?`,
        [
          envelope.ciphertext,
          envelope.iv,
          envelope.authTag,
          this._normalizeKeyVersion(payload.tokenKeyVersion),
          payload.tokenFingerprint,
          id,
        ],
      );
    }

    return SQLiteService.run(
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
        id,
      ],
    );
  }

  upsertLegacyImportedToken({
    clientId,
    payload,
    isUsed,
    status,
    botId,
    subscriptionId,
    notes,
  }) {
    if (this._isV2Schema()) {
      const envelope = this._splitEncryptedEnvelope(payload.encryptedToken);
      return SQLiteService.run(
        `INSERT INTO tokens (
            client_id,
            secret_ciphertext,
            secret_iv,
            secret_auth_tag,
            key_version,
            secret_fingerprint,
            state,
            added_by_user_id,
            added_at,
            last_validated_at,
            notes
          )
         VALUES (?, ?, ?, ?, ?, ?, ?, 'LEGACY_JSON_IMPORT', datetime('now'), datetime('now'), ?)
         ON CONFLICT(client_id) DO UPDATE SET
           secret_ciphertext = excluded.secret_ciphertext,
           secret_iv = excluded.secret_iv,
           secret_auth_tag = excluded.secret_auth_tag,
           key_version = excluded.key_version,
           secret_fingerprint = excluded.secret_fingerprint,
           state = excluded.state,
           notes = excluded.notes,
           last_validated_at = datetime('now')`,
        [
          clientId,
          envelope.ciphertext,
          envelope.iv,
          envelope.authTag,
          this._normalizeKeyVersion(payload.tokenKeyVersion),
          payload.tokenFingerprint,
          this._normalizeLegacyState(status, isUsed),
          notes,
        ],
      );
    }

    return SQLiteService.run(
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
         subscription_id = excluded.subscription_id,
         encrypted_at = datetime('now'),
         notes = excluded.notes,
         last_validated_at = datetime('now')`,
      [
        clientId,
        payload.encryptedToken,
        payload.tokenKeyVersion,
        payload.tokenFingerprint,
        isUsed,
        status,
        botId,
        subscriptionId,
        notes,
      ],
    );
  }

  listTokens(filter = "all") {
    if (this._isV2Schema()) {
      let sql = `SELECT
        t.id,
        t.client_id,
        CASE WHEN t.state = 'assigned' THEN 1 ELSE 0 END AS is_used,
        CASE
          WHEN t.state IN ('broken', 'disabled', 'revoked') THEN 0
          ELSE 1
        END AS is_valid,
        b.discord_client_id AS used_by_bot_id,
        t.state AS status
       FROM tokens t
       LEFT JOIN bots b ON b.token_id = t.id`;

      if (filter === "available") {
        sql += " WHERE t.state = 'available'";
      } else if (filter === "used") {
        sql += " WHERE t.state = 'assigned'";
      } else if (filter === "invalid") {
        sql += " WHERE t.state IN ('broken', 'disabled', 'revoked')";
      }

      sql += " ORDER BY t.added_at ASC, t.id ASC";
      return SQLiteService.all(sql);
    }

    let sql = `SELECT
      id,
      client_id,
      is_used,
      is_valid,
      used_by_bot_id,
      status
     FROM tokens`;

    if (filter === "available") {
      sql += " WHERE is_used = 0 AND is_valid = 1";
    } else if (filter === "used") {
      sql += " WHERE is_used = 1";
    } else if (filter === "invalid") {
      sql += " WHERE is_valid = 0";
    }

    sql += " ORDER BY added_at ASC, id ASC";
    return SQLiteService.all(sql);
  }

  findByClientId(clientId) {
    if (this._isV2Schema()) {
      return (
        SQLiteService.get(
          `SELECT
            t.id,
            t.client_id,
            CASE WHEN t.state = 'assigned' THEN 1 ELSE 0 END AS is_used,
            CASE
              WHEN t.state IN ('broken', 'disabled', 'revoked') THEN 0
              ELSE 1
            END AS is_valid,
            b.discord_client_id AS used_by_bot_id,
            t.state AS status
           FROM tokens t
           LEFT JOIN bots b ON b.token_id = t.id
           WHERE t.client_id = ?`,
          [clientId],
        ) || null
      );
    }

    return (
      SQLiteService.get(
        `SELECT
          id,
          client_id,
          is_used,
          is_valid,
          used_by_bot_id,
          status
         FROM tokens
         WHERE client_id = ?`,
        [clientId],
      ) || null
    );
  }

  deleteByClientId(clientId) {
    return SQLiteService.run("DELETE FROM tokens WHERE client_id = ?", [clientId]);
  }

  setStateByClientId(clientId, state) {
    if (this._isV2Schema()) {
      return SQLiteService.run(
        `UPDATE tokens
         SET state = ?,
             last_validated_at = datetime('now')
         WHERE client_id = ?`,
        [state, clientId],
      );
    }

    const normalized = String(state || "").toLowerCase();
    const isActive = normalized === "available" || normalized === "assigned";
    const isAssigned = normalized === "assigned";

    return SQLiteService.run(
      `UPDATE tokens
       SET is_used = ?,
           is_valid = ?,
           status = ?,
           used_by_bot_id = CASE WHEN ? = 1 THEN used_by_bot_id ELSE NULL END,
           subscription_id = CASE WHEN ? = 1 THEN subscription_id ELSE NULL END,
           last_validated_at = datetime('now')
       WHERE client_id = ?`,
      [isAssigned ? 1 : 0, isActive ? 1 : 0, normalized, isAssigned ? 1 : 0, isAssigned ? 1 : 0, clientId],
    );
  }

  markBrokenById(id) {
    if (this._isV2Schema()) {
      return SQLiteService.run(
        `UPDATE tokens
         SET state = 'broken',
             last_validated_at = datetime('now')
         WHERE id = ?`,
        [id],
      );
    }

    return SQLiteService.run(
      `UPDATE tokens
       SET is_valid = 0,
           status = 'broken',
           last_validated_at = datetime('now')
       WHERE id = ?`,
      [id],
    );
  }

  markValidatedById(id) {
    return SQLiteService.run(
      `UPDATE tokens
       SET last_validated_at = datetime('now')
       WHERE id = ?`,
      [id],
    );
  }

  _isV2Schema() {
    if (!SQLiteService.initialized || !SQLiteService.tableExists("tokens")) {
      return false;
    }

    return SQLiteService.getTableSchema("tokens").some(
      (column) => column.name === "secret_ciphertext",
    );
  }

  _resolveBotRow(botIdentity) {
    if (this._isV2Schema()) {
      return (
        SQLiteService.get(
          `SELECT id, token_id, subscription_id, discord_client_id
           FROM bots
           WHERE discord_client_id = ?
              OR id = ?`,
          [botIdentity, botIdentity],
        ) || null
      );
    }

    return (
      SQLiteService.get(
        `SELECT
          bot_id AS id,
          token_id,
          subscription_id,
          bot_id AS discord_client_id
         FROM bots
         WHERE bot_id = ?`,
        [botIdentity],
      ) || null
    );
  }

  _resolveTokenRow(tokenIdOrClientId) {
    const sql =
      typeof tokenIdOrClientId === "number"
        ? "SELECT id, client_id FROM tokens WHERE id = ?"
        : "SELECT id, client_id FROM tokens WHERE client_id = ?";
    return SQLiteService.get(sql, [tokenIdOrClientId]) || null;
  }

  _splitEncryptedEnvelope(encryptedToken) {
    const [version, iv, authTag, ciphertext] = String(encryptedToken || "").split(
      ":",
      4,
    );

    if (version !== "v1" || !iv || !authTag || !ciphertext) {
      throw new Error("Invalid encrypted token envelope");
    }

    return {
      iv,
      authTag,
      ciphertext,
    };
  }

  _normalizeKeyVersion(version) {
    const numericVersion = String(version || "").match(/\d+/)?.[0];
    if (!numericVersion) {
      throw new Error(`Unsupported token key version: ${version}`);
    }

    return Number(numericVersion);
  }

  _normalizeLegacyState(status, isUsed) {
    const normalized = String(status || "").toLowerCase();
    if (normalized === "disabled") return "disabled";
    if (normalized === "broken") return "broken";
    if (normalized === "revoked") return "revoked";
    return isUsed ? "assigned" : "available";
  }

  _envelopeExpr(alias) {
    return `('v1:' || ${alias}.secret_iv || ':' || ${alias}.secret_auth_tag || ':' || ${alias}.secret_ciphertext)`;
  }

  _keyVersionExpr(alias) {
    return `('v' || ${alias}.key_version)`;
  }
}

export default TokenRepository;
