import SQLiteService from "../SQLiteService.js";

export class LicenseRepository {
  create({
    code,
    duration,
    maxUses,
    maxBotsPerUse,
    note,
    status,
    createdBy,
  }) {
    SQLiteService.run(
      `INSERT INTO license_codes (
        code,
        duration,
        max_uses,
        max_bots_per_use,
        used_count,
        note,
        status,
        created_at,
        created_by
      ) VALUES (?, ?, ?, ?, 0, ?, ?, datetime('now'), ?)`,
      [code, duration, maxUses, maxBotsPerUse, note, status, createdBy],
    );

    return this.findByCode(code);
  }

  findByCode(code) {
    const row = SQLiteService.get(
      `SELECT
        code,
        duration,
        max_uses,
        max_bots_per_use,
        used_count,
        note,
        status,
        created_at,
        created_by
       FROM license_codes
       WHERE code = ?`,
      [code],
    );

    return row ? this._mapCode(row) : null;
  }

  findUsageByBeneficiary(code, beneficiaryUserId) {
    return (
      SQLiteService.get(
        `SELECT id
         FROM license_usage
         WHERE code = ?
           AND COALESCE(beneficiary_user_id, user_id) = ?`,
        [code, beneficiaryUserId],
      ) || null
    );
  }

  consumeUsage({
    code,
    nextUsedCount,
    nextStatus,
    subscriptionId,
    timeExtensionMinutes,
    actorUserId,
    beneficiaryUserId,
    operation,
  }) {
    let usageId = null;

    SQLiteService.transaction(() => {
      SQLiteService.run(
        "UPDATE license_codes SET used_count = ?, status = ? WHERE code = ?",
        [nextUsedCount, nextStatus, code],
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

      usageId = Number(result.lastInsertRowid);
    });

    return usageId;
  }

  findLatestUsageByBeneficiary(code, beneficiaryUserId) {
    return (
      SQLiteService.get(
        `SELECT id
         FROM license_usage
         WHERE code = ?
           AND COALESCE(beneficiary_user_id, user_id) = ?
         ORDER BY redeemed_at DESC
         LIMIT 1`,
        [code, beneficiaryUserId],
      ) || null
    );
  }

  revertUsageById(usageId, activeStatus, usedStatus) {
    const usage = SQLiteService.get(
      "SELECT id, code FROM license_usage WHERE id = ?",
      [usageId],
    );
    if (!usage) {
      return null;
    }

    const license = this.findByCode(usage.code);
    if (!license) {
      return null;
    }

    const nextUsedCount = Math.max(0, license.usedCount - 1);
    const nextStatus =
      nextUsedCount >= license.maxUses ? usedStatus : activeStatus;

    SQLiteService.transaction(() => {
      SQLiteService.run("DELETE FROM license_usage WHERE id = ?", [usageId]);
      SQLiteService.run(
        "UPDATE license_codes SET used_count = ?, status = ? WHERE code = ?",
        [nextUsedCount, nextStatus, usage.code],
      );
    });

    return {
      code: usage.code,
      nextUsedCount,
      nextStatus,
    };
  }

  listAll() {
    return SQLiteService.all(
      `SELECT
        code,
        duration,
        max_uses,
        max_bots_per_use,
        used_count,
        note,
        status,
        created_at,
        created_by
       FROM license_codes
       ORDER BY created_at DESC`,
    ).map((row) => this._mapCode(row));
  }

  deleteByCode(code) {
    return SQLiteService.run("DELETE FROM license_codes WHERE code = ?", [code]);
  }

  updateStatus(code, status) {
    return SQLiteService.run(
      "UPDATE license_codes SET status = ? WHERE code = ?",
      [status, code],
    );
  }

  getStats() {
    return SQLiteService.get(
      `SELECT
        COUNT(*) as total,
        SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) as active,
        SUM(CASE WHEN status = 'used' THEN 1 ELSE 0 END) as used,
        SUM(used_count) as totalUses
       FROM license_codes`,
    );
  }

  _mapCode(row) {
    return {
      code: row.code,
      duration: row.duration,
      maxUses: row.max_uses,
      maxBotsPerUse: row.max_bots_per_use,
      usedCount: row.used_count,
      note: row.note,
      status: row.status,
      createdAt: row.created_at,
      createdBy: row.created_by,
    };
  }
}

export default LicenseRepository;
