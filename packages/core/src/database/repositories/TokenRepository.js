import db from "../SQLiteService.js";
import { conflict, notFound } from "../../utils/errors.js";

const SELECT = `SELECT
  t.id,
  t.client_id AS clientId,
  t.state,
  b.discord_client_id AS botId,
  b.subscription_id AS subscriptionId,
  t.notes,
  t.added_at AS addedAt,
  t.added_by_user_id AS addedBy,
  t.last_validated_at AS lastValidatedAt,
  t.last_validation_error AS lastValidationError
FROM tokens t
LEFT JOIN bots b ON b.token_id = t.id`;

/** The secret in the "v1:iv:tag:ciphertext" form that SecretManager reads. */
const SECRET = `SELECT
  t.id,
  t.client_id AS clientId,
  b.discord_client_id AS botId,
  'v1:' || t.secret_iv || ':' || t.secret_auth_tag || ':' || t.secret_ciphertext AS encryptedToken,
  'v' || t.key_version AS tokenKeyVersion
FROM tokens t
LEFT JOIN bots b ON b.token_id = t.id`;

const FILTERS = {
  all: "",
  available: "WHERE t.state = 'available'",
  used: "WHERE t.state = 'assigned'",
  invalid: "WHERE t.state IN ('broken', 'disabled', 'revoked')",
};

function secretColumns(payload) {
  const [version, iv, tag, ciphertext] = String(payload.encryptedToken).split(":", 4);
  const keyVersion = Number(/\d+/.exec(payload.tokenKeyVersion)?.[0]);
  if (version !== "v1" || !iv || !tag || !ciphertext || !keyVersion) {
    throw new Error("Invalid encrypted token envelope");
  }
  return [ciphertext, iv, tag, keyVersion, payload.tokenFingerprint];
}

export class TokenRepository {
  /** @param {string | number} selector a row ID or a Discord client ID */
  find(selector) {
    const value = String(selector ?? "").trim();
    // Client IDs have 17 digits or more, so a row ID is never mistaken for one.
    if (/^\d{1,15}$/.test(value)) {
      const byId = db.get(`${SELECT} WHERE t.id = ?`, [Number(value)]);
      if (byId) return byId;
    }
    return db.get(`${SELECT} WHERE t.client_id = ?`, [value]);
  }

  findByClientId(clientId) {
    return db.get(`${SELECT} WHERE t.client_id = ?`, [String(clientId)]);
  }

  findByBotId(botId) {
    return db.get(`${SELECT} WHERE b.discord_client_id = ? OR b.id = ?`, [botId, botId]);
  }

  findByFingerprint(fingerprint) {
    return db.get(`${SELECT} WHERE t.secret_fingerprint = ?`, [fingerprint]);
  }

  findSecretByBotId(botId) {
    return db.get(`${SECRET} WHERE b.discord_client_id = ? OR b.id = ?`, [botId, botId]);
  }

  /** @param {"all" | "available" | "used" | "invalid"} [filter] */
  list(filter = "all") {
    return db.all(`${SELECT} ${FILTERS[filter] ?? ""} ORDER BY t.added_at, t.id`);
  }

  listSecrets() {
    return db.all(SECRET);
  }

  /** The tokens that can still work. Switched-off and revoked ones aren't tested. */
  listTestable() {
    return db.all(`${SECRET} WHERE t.state IN ('available', 'assigned')`);
  }

  countByState() {
    return db.all("SELECT state, COUNT(*) AS count FROM tokens GROUP BY state");
  }

  /** Adds a token, or renews the secret of a known one. A token that runs a bot keeps running it. */
  save({ clientId, payload, addedBy, notes = null }) {
    return db.transaction(() => {
      const owner = this.findByFingerprint(payload.tokenFingerprint);
      if (owner && owner.clientId !== clientId) {
        throw conflict("That token is already stored for another bot.");
      }
      db.run(
        `INSERT INTO tokens
           (client_id, secret_ciphertext, secret_iv, secret_auth_tag, key_version, secret_fingerprint,
            state, added_by_user_id, added_at, last_validated_at, notes)
         VALUES (?, ?, ?, ?, ?, ?, 'available', ?, datetime('now'), datetime('now'), ?)
         ON CONFLICT (client_id) DO UPDATE SET
           secret_ciphertext = excluded.secret_ciphertext,
           secret_iv = excluded.secret_iv,
           secret_auth_tag = excluded.secret_auth_tag,
           key_version = excluded.key_version,
           secret_fingerprint = excluded.secret_fingerprint,
           state = CASE
             WHEN EXISTS (SELECT 1 FROM bots b WHERE b.token_id = tokens.id) THEN 'assigned'
             ELSE 'available'
           END,
           notes = COALESCE(excluded.notes, tokens.notes),
           last_validated_at = excluded.last_validated_at,
           last_validation_error = NULL,
           disabled_at = NULL,
           revoked_at = NULL`,
        [clientId, ...secretColumns(payload), addedBy || "system", notes],
      );
      return this.findByClientId(clientId);
    });
  }

  /** Changes how a secret is stored, not the token itself. Used for key rotation. */
  replaceEncryptedPayload(id, payload) {
    return db.run(
      `UPDATE tokens
       SET secret_ciphertext = ?, secret_iv = ?, secret_auth_tag = ?, key_version = ?, secret_fingerprint = ?
       WHERE id = ?`,
      [...secretColumns(payload), id],
    );
  }

  remove(selector) {
    return db.transaction(() => {
      const token = this._require(selector);
      if (token.botId) {
        throw conflict(`Token ${token.clientId} runs bot ${token.botId}.`);
      }
      db.run("DELETE FROM tokens WHERE id = ?", [token.id]);
      return token;
    });
  }

  setState(selector, state) {
    const token = this._require(selector);
    db.run(
      `UPDATE tokens SET
         state = ?,
         disabled_at = CASE WHEN ? = 'disabled' THEN datetime('now') END,
         revoked_at = CASE WHEN ? = 'revoked' THEN datetime('now') END
       WHERE id = ?`,
      [state, state, state, token.id],
    );
    return this.find(token.id);
  }

  markBroken(id, reason) {
    return db.run(
      `UPDATE tokens SET state = 'broken', last_validated_at = datetime('now'), last_validation_error = ?
       WHERE id = ?`,
      [reason, id],
    );
  }

  markValidated(id) {
    return db.run(
      "UPDATE tokens SET last_validated_at = datetime('now'), last_validation_error = NULL WHERE id = ?",
      [id],
    );
  }

  _require(selector) {
    const token = this.find(selector);
    if (!token) throw notFound("Token not found.");
    return token;
  }
}

export default TokenRepository;
