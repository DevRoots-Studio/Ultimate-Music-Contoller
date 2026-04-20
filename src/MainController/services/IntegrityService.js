import SQLiteService from "../../shared/database/SQLiteService.js";
import logger from "../../shared/utils/logger.js";
import TokenRepository from "../../shared/database/repositories/TokenRepository.js";

class IntegrityService {
  constructor(mainController) {
    this.mainController = mainController;
    this.tokenRepository = new TokenRepository();
  }

  async initialize() {
    logger.info("Initializing Integrity Service...", "IntegrityService");
    logger.success("Integrity Service initialized", "IntegrityService");
  }

  async runAllChecks() {
    if (!SQLiteService.initialized) {
      return { ok: true, issues: [] };
    }

    const issues = [];
    const checks = this._buildChecks();

    for (const check of checks) {
      const rows = SQLiteService.all(check.sql);
      if (rows.length > 0) {
        issues.push({
          type: check.type,
          count: rows.length,
          samples: rows.slice(0, 5),
        });
      }
    }

    return { ok: issues.length === 0, issues };
  }

  async repairTokenStateDrift() {
    if (!SQLiteService.initialized) {
      return { repaired: 0, broken: 0, detached: 0 };
    }

    let repaired = 0;
    let broken = 0;
    let detached = 0;

    if (this.tokenRepository._isV2Schema()) {
      const availableButBound = SQLiteService.all(
        `SELECT t.id
         FROM tokens t
         JOIN bots b ON b.token_id = t.id
         WHERE t.state = 'available'`,
      );
      for (const token of availableButBound) {
        SQLiteService.run(
          `UPDATE tokens
           SET state = 'assigned',
               last_validated_at = datetime('now')
           WHERE id = ?`,
          [token.id],
        );
        repaired++;
      }

      const assignedWithoutBot = SQLiteService.all(
        `SELECT t.id
         FROM tokens t
         LEFT JOIN bots b ON b.token_id = t.id
         WHERE t.state = 'assigned'
           AND b.id IS NULL`,
      );
      for (const token of assignedWithoutBot) {
        SQLiteService.run(
          `UPDATE tokens
           SET state = 'broken',
               last_validated_at = datetime('now')
           WHERE id = ?`,
          [token.id],
        );
        broken++;
      }
    } else {
      const availableButBound = SQLiteService.all(
        `SELECT id, used_by_bot_id
         FROM tokens
         WHERE status = 'available' AND used_by_bot_id IS NOT NULL`,
      );
      for (const token of availableButBound) {
        const bot = SQLiteService.get(
          "SELECT subscription_id FROM bots WHERE bot_id = ?",
          [token.used_by_bot_id],
        );

        if (bot?.subscription_id) {
          SQLiteService.run(
            `UPDATE tokens
             SET is_used = 1,
                 status = 'assigned',
                 subscription_id = ?,
                 last_validated_at = datetime('now')
             WHERE id = ?`,
            [bot.subscription_id, token.id],
          );
          repaired++;
        } else {
          SQLiteService.run(
            `UPDATE tokens
             SET is_used = 0,
                 status = 'available',
                 used_by_bot_id = NULL,
                 subscription_id = NULL,
                 last_validated_at = datetime('now')
             WHERE id = ?`,
            [token.id],
          );
          detached++;
        }
      }

      const assignedWithoutBot = SQLiteService.all(
        `SELECT id
         FROM tokens
         WHERE status = 'assigned'
           AND (
             used_by_bot_id IS NULL
             OR NOT EXISTS (SELECT 1 FROM bots b WHERE b.bot_id = tokens.used_by_bot_id)
           )`,
      );
      for (const token of assignedWithoutBot) {
        SQLiteService.run(
          `UPDATE tokens
           SET is_used = 0,
               is_valid = 0,
               status = 'broken',
               used_by_bot_id = NULL,
               subscription_id = NULL,
               last_validated_at = datetime('now')
           WHERE id = ?`,
          [token.id],
        );
        broken++;
      }

      const assignedMissingSubscription = SQLiteService.all(
        `SELECT t.id, b.subscription_id
         FROM tokens t
         JOIN bots b ON b.bot_id = t.used_by_bot_id
         WHERE t.status = 'assigned'
           AND (t.subscription_id IS NULL OR t.subscription_id = '')`,
      );
      for (const token of assignedMissingSubscription) {
        SQLiteService.run(
          `UPDATE tokens
           SET subscription_id = ?,
               last_validated_at = datetime('now')
           WHERE id = ?`,
          [token.subscription_id, token.id],
        );
        repaired++;
      }
    }

    if (repaired > 0 || broken > 0 || detached > 0) {
      logger.warn(
        `Token state repair complete (repaired=${repaired}, broken=${broken}, detached=${detached})`,
        "IntegrityService",
      );
    }

    return { repaired, broken, detached };
  }

  _buildChecks() {
    if (this.tokenRepository._isV2Schema()) {
      return [
        {
          type: "TOKEN_AVAILABLE_WITH_BOT_LINK",
          sql: `SELECT t.id, t.client_id, b.discord_client_id AS used_by_bot_id, b.subscription_id
                FROM tokens t
                JOIN bots b ON b.token_id = t.id
                WHERE t.state = 'available'`,
        },
        {
          type: "TOKEN_ASSIGNED_WITHOUT_BOT",
          sql: `SELECT t.id, t.client_id
                FROM tokens t
                LEFT JOIN bots b ON b.token_id = t.id
                WHERE t.state = 'assigned'
                  AND b.id IS NULL`,
        },
        {
          type: "ACTIVE_BOT_WITHOUT_VALID_TOKEN",
          sql: `SELECT
                  b.discord_client_id AS bot_id,
                  b.subscription_id,
                  t.id AS token_id,
                  t.state AS token_status,
                  1 AS is_valid
                FROM bots b
                JOIN subscriptions s ON s.id = b.subscription_id
                LEFT JOIN tokens t ON t.id = b.token_id
                WHERE s.status = 'active'
                  AND s.ends_at > datetime('now')
                  AND b.desired_state != 'retired'
                  AND (
                    t.id IS NULL
                    OR t.state IN ('broken', 'disabled', 'revoked')
                  )`,
        },
        {
          type: "DUPLICATE_CLIENT_ID",
          sql: `SELECT client_id, COUNT(*) as duplicate_count
                FROM tokens
                GROUP BY client_id
                HAVING COUNT(*) > 1`,
        },
        {
          type: "DUPLICATE_TOKEN_FINGERPRINT",
          sql: `SELECT secret_fingerprint AS token_fingerprint, COUNT(*) as duplicate_count
                FROM tokens
                WHERE secret_fingerprint IS NOT NULL
                GROUP BY secret_fingerprint
                HAVING COUNT(*) > 1`,
        },
      ];
    }

    return [
      {
        type: "TOKEN_AVAILABLE_WITH_BOT_LINK",
        sql: `SELECT id, client_id, used_by_bot_id, subscription_id
              FROM tokens
              WHERE status = 'available' AND used_by_bot_id IS NOT NULL`,
      },
      {
        type: "TOKEN_ASSIGNED_WITHOUT_BOT",
        sql: `SELECT t.id, t.client_id, t.used_by_bot_id, t.subscription_id
              FROM tokens t
              WHERE t.status = 'assigned'
                AND (
                  t.used_by_bot_id IS NULL
                  OR NOT EXISTS (
                    SELECT 1 FROM bots b WHERE b.bot_id = t.used_by_bot_id
                  )
                )`,
      },
      {
        type: "ACTIVE_BOT_WITHOUT_VALID_TOKEN",
        sql: `SELECT b.bot_id, b.subscription_id, t.id as token_id, t.status as token_status, t.is_valid
              FROM bots b
              JOIN subscriptions s ON s.id = b.subscription_id
              LEFT JOIN tokens t ON t.used_by_bot_id = b.bot_id
              WHERE s.status = 'active'
                AND s.end_date > datetime('now')
                AND (
                  t.id IS NULL
                  OR t.status IN ('broken', 'disabled', 'revoked')
                  OR t.is_valid = 0
                )`,
      },
      {
        type: "DUPLICATE_CLIENT_ID",
        sql: `SELECT client_id, COUNT(*) as duplicate_count
              FROM tokens
              GROUP BY client_id
              HAVING COUNT(*) > 1`,
      },
      {
        type: "DUPLICATE_TOKEN_FINGERPRINT",
        sql: `SELECT token_fingerprint, COUNT(*) as duplicate_count
              FROM tokens
              WHERE token_fingerprint IS NOT NULL
              GROUP BY token_fingerprint
              HAVING COUNT(*) > 1`,
      },
    ];
  }
}

export default IntegrityService;
