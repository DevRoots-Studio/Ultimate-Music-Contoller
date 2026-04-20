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
    if (this._isV2Schema()) {
      SQLiteService.run(
        `INSERT INTO license_codes (
          code,
          duration_spec,
          max_uses,
          max_bots_per_use,
          used_count,
          note,
          status,
          created_at,
          updated_at,
          created_by_user_id
        ) VALUES (?, ?, ?, ?, 0, ?, ?, datetime('now'), datetime('now'), ?)`,
        [
          code,
          duration,
          maxUses,
          maxBotsPerUse,
          note,
          this._statusForWrite(status),
          createdBy,
        ],
      );

      return this.findByCode(code);
    }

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
    const row = this._isV2Schema()
      ? SQLiteService.get(
          `SELECT
            code,
            duration_spec AS duration,
            max_uses,
            max_bots_per_use,
            used_count,
            note,
            ${this._statusReadExpr("license_codes")} AS status,
            created_at,
            created_by_user_id AS created_by
           FROM license_codes
           WHERE code = ?`,
          [code],
        )
      : SQLiteService.get(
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
    return this._isV2Schema()
      ? (
          SQLiteService.get(
            `SELECT id
             FROM license_usage
             WHERE code = ?
               AND beneficiary_user_id = ?`,
            [code, beneficiaryUserId],
          ) || null
        )
      : (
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

    if (this._isV2Schema()) {
      SQLiteService.transaction(() => {
        SQLiteService.run(
          `UPDATE license_codes
           SET used_count = ?,
               status = ?,
               updated_at = datetime('now')
           WHERE code = ?`,
          [nextUsedCount, this._statusForWrite(nextStatus), code],
        );

        const result = SQLiteService.run(
          `INSERT INTO license_usage (
             code,
             redeemed_by_user_id,
             beneficiary_user_id,
             subscription_id,
             operation,
             duration_spec,
             created_at
           )
           SELECT
             code,
             ?,
             ?,
             ?,
             ?,
             duration_spec,
             datetime('now')
           FROM license_codes
           WHERE code = ?`,
          [
            actorUserId,
            beneficiaryUserId,
            subscriptionId,
            this._operationForWrite(operation),
            code,
          ],
        );

        if (result.changes === 0) {
          throw new Error(`License ${code} was not found during consumption`);
        }

        usageId = Number(result.lastInsertRowid);
      });

      return usageId;
    }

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
    return this._isV2Schema()
      ? (
          SQLiteService.get(
            `SELECT id
             FROM license_usage
             WHERE code = ?
               AND beneficiary_user_id = ?
             ORDER BY created_at DESC
             LIMIT 1`,
            [code, beneficiaryUserId],
          ) || null
        )
      : (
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

      if (this._isV2Schema()) {
        SQLiteService.run(
          `UPDATE license_codes
           SET used_count = ?,
               status = ?,
               updated_at = datetime('now')
           WHERE code = ?`,
          [nextUsedCount, this._statusForWrite(nextStatus), usage.code],
        );
        return;
      }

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
    const rows = this._isV2Schema()
      ? SQLiteService.all(
          `SELECT
            code,
            duration_spec AS duration,
            max_uses,
            max_bots_per_use,
            used_count,
            note,
            ${this._statusReadExpr("license_codes")} AS status,
            created_at,
            created_by_user_id AS created_by
           FROM license_codes
           ORDER BY created_at DESC`,
        )
      : SQLiteService.all(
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
        );

    return rows.map((row) => this._mapCode(row));
  }

  listUsageHistoryByUser(userId, limit = 15) {
    if (this._isV2Schema()) {
      return SQLiteService.all(
        `SELECT
          u.code,
          u.subscription_id,
          u.created_at AS redeemed_at,
          c.duration_spec AS duration
         FROM license_usage u
         LEFT JOIN license_codes c ON c.code = u.code
         WHERE u.beneficiary_user_id = ?
         ORDER BY u.created_at DESC
         LIMIT ?`,
        [userId, limit],
      );
    }

    return SQLiteService.all(
      `SELECT
        u.code,
        u.subscription_id,
        u.redeemed_at,
        c.duration
       FROM license_usage u
       LEFT JOIN license_codes c ON c.code = u.code
       WHERE COALESCE(u.beneficiary_user_id, u.user_id) = ?
       ORDER BY u.redeemed_at DESC
       LIMIT ?`,
      [userId, limit],
    );
  }

  deleteByCode(code) {
    return SQLiteService.run("DELETE FROM license_codes WHERE code = ?", [code]);
  }

  updateStatus(code, status) {
    if (this._isV2Schema()) {
      return SQLiteService.run(
        `UPDATE license_codes
         SET status = ?,
             updated_at = datetime('now')
         WHERE code = ?`,
        [this._statusForWrite(status), code],
      );
    }

    return SQLiteService.run(
      "UPDATE license_codes SET status = ? WHERE code = ?",
      [status, code],
    );
  }

  getStats() {
    return this._isV2Schema()
      ? SQLiteService.get(
          `SELECT
            COUNT(*) AS total,
            SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active,
            SUM(CASE WHEN status = 'exhausted' THEN 1 ELSE 0 END) AS used,
            SUM(used_count) AS totalUses
           FROM license_codes`,
        )
      : SQLiteService.get(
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

  _isV2Schema() {
    if (!SQLiteService.initialized || !SQLiteService.tableExists("license_codes")) {
      return false;
    }

    return SQLiteService.getTableSchema("license_codes").some(
      (column) => column.name === "duration_spec",
    );
  }

  _statusReadExpr(tableAlias) {
    return `CASE
      WHEN ${tableAlias}.status = 'exhausted' THEN 'used'
      WHEN ${tableAlias}.status = 'revoked' THEN 'disabled'
      ELSE ${tableAlias}.status
    END`;
  }

  _statusForWrite(status) {
    switch (String(status || "").toLowerCase()) {
      case "used":
        return "exhausted";
      case "expired":
        return "disabled";
      default:
        return String(status || "active").toLowerCase();
    }
  }

  _operationForWrite(operation) {
    const normalized = String(operation || "").toLowerCase();
    if (
      normalized === "create_subscription" ||
      normalized === "extend_subscription" ||
      normalized === "restore_subscription" ||
      normalized === "scale_subscription"
    ) {
      return normalized;
    }

    return "create_subscription";
  }
}

export default LicenseRepository;
