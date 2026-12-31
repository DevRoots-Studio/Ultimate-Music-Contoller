import db from "../SQLiteService.js";
import { conflict, invalid, notFound } from "../../utils/errors.js";

const SELECT = `SELECT
  c.code,
  c.duration_spec AS duration,
  c.max_uses AS maxUses,
  c.max_bots_per_use AS maxBotsPerUse,
  c.used_count AS usedCount,
  c.note,
  CASE
    WHEN c.status = 'exhausted' THEN 'used'
    WHEN c.status = 'revoked' THEN 'disabled'
    WHEN c.status = 'active' AND c.expires_at IS NOT NULL
      AND datetime(c.expires_at) <= datetime('now') THEN 'expired'
    ELSE c.status
  END AS status,
  c.created_at AS createdAt,
  c.created_by_user_id AS createdBy,
  c.expires_at AS expiresAt
FROM license_codes c`;

const OPERATIONS = new Set([
  "create_subscription",
  "extend_subscription",
  "restore_subscription",
  "scale_subscription",
]);

export class LicenseRepository {
  create({ code, duration, maxUses, maxBotsPerUse, note, createdBy, expiresAt = null }) {
    db.run(
      `INSERT INTO license_codes
         (code, duration_spec, max_uses, max_bots_per_use, used_count, note, status, created_at, updated_at,
          created_by_user_id, expires_at)
       VALUES (?, ?, ?, ?, 0, ?, 'active', datetime('now'), datetime('now'), ?, ?)`,
      [code, duration, maxUses, maxBotsPerUse, note || null, createdBy, expiresAt],
    );
    return this.findByCode(code);
  }

  /** Ignores upper and lower case, but an exact match wins. */
  findByCode(code) {
    const value = String(code ?? "").trim();
    return db.get(`${SELECT} WHERE c.code = ? COLLATE NOCASE ORDER BY c.code = ? DESC`, [
      value,
      value,
    ]);
  }

  listAll() {
    return db.all(`${SELECT} ORDER BY c.created_at DESC, c.code`);
  }

  findUsageByBeneficiary(code, userId) {
    return db.get(
      "SELECT id FROM license_usage WHERE code = ? AND beneficiary_user_id = ? ORDER BY id DESC",
      [code, userId],
    );
  }

  /**
   * Uses a code once. Counting and recording happen together, so a code with one use left can't be
   * redeemed twice at the same moment.
   * @returns {{ usageId: number, exhausted: boolean }}
   */
  consume({ code, subscriptionId, actorUserId, beneficiaryUserId, operation, change = {} }) {
    if (!OPERATIONS.has(operation)) throw new Error(`Unknown licence operation: ${operation}`);
    return db.transaction(() => {
      const { changes } = db.run(
        `UPDATE license_codes SET
           used_count = used_count + 1,
           status = CASE WHEN used_count + 1 >= max_uses THEN 'exhausted' ELSE status END,
           updated_at = datetime('now')
         WHERE code = ? AND status = 'active' AND used_count < max_uses
           AND (expires_at IS NULL OR datetime(expires_at) > datetime('now'))`,
        [code],
      );
      if (changes === 0) throw invalid("This code can't be used any more.");
      if (this.findUsageByBeneficiary(code, beneficiaryUserId)) {
        throw conflict("This subscription owner has already used this code.");
      }
      const { lastInsertRowid } = db.run(
        `INSERT INTO license_usage
           (code, redeemed_by_user_id, beneficiary_user_id, subscription_id, operation, duration_spec,
            previous_ends_at, new_ends_at, previous_max_bots, new_max_bots, created_at)
         SELECT code, ?, ?, ?, ?, duration_spec, ?, ?, ?, ?, datetime('now')
         FROM license_codes WHERE code = ?`,
        [
          actorUserId,
          beneficiaryUserId,
          subscriptionId,
          operation,
          change.previousEndsAt ?? null,
          change.newEndsAt ?? null,
          change.previousMaxBots ?? null,
          change.newMaxBots ?? null,
          code,
        ],
      );
      return {
        usageId: Number(lastInsertRowid),
        exhausted: this.findByCode(code).status === "used",
      };
    });
  }

  /** Takes back one use, after something that followed it failed. */
  revertUsage(usageId) {
    return db.transaction(() => {
      const usage = db.get("SELECT code FROM license_usage WHERE id = ?", [usageId]);
      if (!usage) return null;
      db.run("DELETE FROM license_usage WHERE id = ?", [usageId]);
      db.run(
        `UPDATE license_codes SET
           used_count = MAX(0, used_count - 1),
           status = CASE WHEN status = 'exhausted' THEN 'active' ELSE status END,
           updated_at = datetime('now')
         WHERE code = ?`,
        [usage.code],
      );
      return usage.code;
    });
  }

  listUsageByCode(code, limit = 25) {
    return db.all(
      `SELECT id, code, redeemed_by_user_id AS redeemedBy, beneficiary_user_id AS beneficiaryId,
              subscription_id AS subscriptionId, operation, duration_spec AS duration,
              previous_ends_at AS previousEndsAt, new_ends_at AS newEndsAt, created_at AS createdAt
       FROM license_usage WHERE code = ? ORDER BY id DESC LIMIT ?`,
      [code, Math.min(Math.max(1, Number(limit) || 25), 200)],
    );
  }

  listUsageByUser(userId, limit = 25) {
    return db.all(
      `SELECT code, subscription_id AS subscriptionId, operation, duration_spec AS duration,
              new_ends_at AS newEndsAt, created_at AS createdAt
       FROM license_usage WHERE beneficiary_user_id = ? OR redeemed_by_user_id = ?
       ORDER BY id DESC LIMIT ?`,
      [userId, userId, limit],
    );
  }

  remove(code) {
    const license = this.findByCode(code);
    if (!license) throw notFound("License code not found.");
    if (db.get("SELECT 1 FROM license_usage WHERE code = ?", [code])) {
      throw conflict("This code has been used, so its history is kept. Disable it instead.");
    }
    db.run("DELETE FROM license_codes WHERE code = ?", [code]);
    return license;
  }

  disable(code) {
    const { changes } = db.run(
      "UPDATE license_codes SET status = 'disabled', updated_at = datetime('now') WHERE code = ?",
      [code],
    );
    if (changes === 0) throw notFound("License code not found.");
    return this.findByCode(code);
  }

  getStats() {
    return db.get(
      `SELECT COUNT(*) AS total,
              COALESCE(SUM(status = 'active'), 0) AS active,
              COALESCE(SUM(status = 'exhausted'), 0) AS used,
              COALESCE(SUM(used_count), 0) AS totalUses
       FROM license_codes`,
    );
  }
}

export default LicenseRepository;
