import SQLiteService from "../SQLiteService.js";

export class TokenRepository {
  findByAssignedBotId(botId) {
    return SQLiteService.get(
      `SELECT
        id,
        client_id,
        token,
        encrypted_token,
        token_key_version,
        token_fingerprint
       FROM tokens
       WHERE used_by_bot_id = ?`,
      [botId],
    );
  }

  findAssignedBotIdByFingerprint(fingerprint) {
    return (
      SQLiteService.get(
        "SELECT used_by_bot_id as botId FROM tokens WHERE token_fingerprint = ?",
        [fingerprint],
      ) || null
    );
  }

  updateEncryptedTokenForAssignedBot(botId, payload) {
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

  upsertAssignedToken({
    clientId,
    payload,
    botId,
    subscriptionId,
  }) {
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

  upsertAvailableToken({
    clientId,
    payload,
    addedBy,
    notes,
  }) {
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
    const sql =
      typeof tokenIdOrClientId === "number"
        ? "UPDATE tokens SET is_used = 1, is_valid = 1, status = 'assigned', used_by_bot_id = ?, subscription_id = ?, last_validated_at = datetime('now') WHERE id = ?"
        : "UPDATE tokens SET is_used = 1, is_valid = 1, status = 'assigned', used_by_bot_id = ?, subscription_id = ?, last_validated_at = datetime('now') WHERE client_id = ?";

    return SQLiteService.run(sql, [botId, subscriptionId, tokenIdOrClientId]);
  }

  releaseAssignedToken(botId) {
    return SQLiteService.run(
      "UPDATE tokens SET is_used = 0, is_valid = 1, status = 'available', used_by_bot_id = NULL, subscription_id = NULL WHERE used_by_bot_id = ?",
      [botId],
    );
  }

  getStatusCounts() {
    return SQLiteService.all(
      "SELECT status, COUNT(*) as count FROM tokens GROUP BY status",
    );
  }

  listHealthCheckRows() {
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

  findSubscriptionIdByBotId(botId) {
    const row = SQLiteService.get(
      "SELECT subscription_id FROM bots WHERE bot_id = ?",
      [botId],
    );
    return row?.subscription_id || null;
  }

  listTokenStorageRows() {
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
}

export default TokenRepository;
