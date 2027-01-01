import fs from "node:fs";
import path from "node:path";
import { BACKUP_DIR } from "../paths.js";
import { invalid, notFound } from "../utils/errors.js";
import { formatBytes } from "../utils/helpers.js";
import logger from "../utils/logger.js";

const DAILY_BACKUPS = 14;
const AUDIT_DAYS = 365;
const DAILY = "daily";

/** Tables per scope, children first. */
const RESET = {
  subscriptions: [
    "player_sessions",
    "player_settings",
    "subscription_warnings",
    "bot_profiles",
    "bots",
    "subscription_admins",
    "subscriptions",
  ],
  tokens: ["player_sessions", "player_settings", "bot_profiles", "bots", "tokens"],
  licenses: ["license_usage", "license_codes"],
  notifications: ["notifications"],
  audit: ["audit_logs"],
};
RESET.all = [
  ...new Set([
    ...RESET.notifications,
    ...RESET.audit,
    ...RESET.licenses,
    ...RESET.subscriptions,
    ...RESET.tokens,
    "play_history",
    "favorites",
  ]),
];
export const RESET_SCOPES = Object.keys(RESET);

const CHECKS = {
  "Token marked as free but used by a bot": {
    sql: `SELECT t.client_id AS id FROM tokens t JOIN bots b ON b.token_id = t.id WHERE t.state = 'available'`,
    repair: `UPDATE tokens SET state = 'assigned' WHERE state = 'available' AND id IN (SELECT token_id FROM bots)`,
  },
  "Token marked as used but no bot uses it": {
    sql: `SELECT client_id AS id FROM tokens WHERE state = 'assigned' AND id NOT IN (SELECT token_id FROM bots)`,
    repair: `UPDATE tokens SET state = 'available' WHERE state = 'assigned' AND id NOT IN (SELECT token_id FROM bots)`,
  },
  "Bot account differs from its token": {
    sql: `SELECT b.id FROM bots b JOIN tokens t ON t.id = b.token_id WHERE b.discord_client_id <> t.client_id`,
  },
  "Subscription has more bots than its limit": {
    sql: `SELECT s.id FROM subscriptions s WHERE (SELECT COUNT(*) FROM bots b WHERE b.subscription_id = s.id) > s.max_bots`,
  },
  "Frozen subscription without a start of the freeze": {
    sql: `SELECT id FROM subscriptions WHERE status = 'frozen' AND freeze_started_at IS NULL`,
    repair: `UPDATE subscriptions SET freeze_started_at = updated_at WHERE status = 'frozen' AND freeze_started_at IS NULL`,
  },
  "Subscription owner is also listed as admin": {
    sql: `SELECT s.id FROM subscriptions s JOIN subscription_admins a ON a.subscription_id = s.id AND a.user_id = s.owner_user_id`,
    repair: `DELETE FROM subscription_admins WHERE EXISTS (SELECT 1 FROM subscriptions s WHERE s.id = subscription_id AND s.owner_user_id = user_id)`,
  },
  "Licence used more often than recorded": {
    sql: `SELECT c.code AS id FROM license_codes c WHERE c.used_count < (SELECT COUNT(*) FROM license_usage u WHERE u.code = c.code)`,
  },
};

/** The system as a whole: numbers, health, backups and resets. */
export class SystemService {
  constructor(core) {
    this.core = core;
    this.startedAt = Date.now();
  }

  stats() {
    const memory = process.memoryUsage();
    return {
      subscriptions: this.core.subscriptions.repository.countByStatus(),
      bots: { total: this.core.bots.listAll().length, ...this.core.fleet.statistics() },
      tokens: this.core.tokens.stock(),
      licenses: this.core.licenses.repository.getStats(),
      music: {
        topTracks: this.core.player.topTracks({ days: 30, limit: 5 }),
        playsPerDay: this.core.player.playsPerDay(14),
      },
      process: {
        uptimeSeconds: Math.round((Date.now() - this.startedAt) / 1000),
        memoryBytes: memory.rss,
        memory: formatBytes(memory.rss),
        node: process.version,
      },
    };
  }

  /** @returns {{ ok: boolean, issues: { problem: string, count: number, samples: string[], canRepair: boolean }[] }} */
  validate() {
    const { db } = this.core;
    const issues = Object.entries(CHECKS).flatMap(([problem, { sql, repair }]) => {
      const rows = db.all(sql);
      return rows.length
        ? [
            {
              problem,
              count: rows.length,
              samples: rows.slice(0, 5).map((row) => row.id),
              canRepair: Boolean(repair),
            },
          ]
        : [];
    });
    const integrity = db.get("PRAGMA quick_check").quick_check;
    if (integrity !== "ok") {
      issues.push({ problem: "Damaged file", count: 1, samples: [integrity], canRepair: false });
    }
    const orphans = db.all("PRAGMA foreign_key_check");
    if (orphans.length) {
      issues.push({
        problem: "Rows that point to something deleted",
        count: orphans.length,
        samples: [...new Set(orphans.map((row) => row.table))],
        canRepair: false,
      });
    }
    return { ok: issues.length === 0, issues };
  }

  repair({ by = null } = {}) {
    const { db } = this.core;
    const repaired = db.transaction(() =>
      Object.entries(CHECKS).reduce(
        (sum, [, { repair }]) => sum + (repair ? db.run(repair).changes : 0),
        0,
      ),
    );
    if (repaired > 0) this._log("Data repaired", by, { repaired });
    return { repaired, ...this.validate() };
  }

  async backup({ by = null, label = "manual" } = {}) {
    const file = await this.core.db.backup(label);
    if (label !== DAILY) this._log("Backup made", by, { file: path.basename(file) });
    return { name: path.basename(file), size: fs.statSync(file).size };
  }

  listBackups() {
    if (!fs.existsSync(BACKUP_DIR)) return [];
    return fs
      .readdirSync(BACKUP_DIR)
      .filter((name) => /\.(sqlite|db)$/.test(name))
      .map((name) => {
        const { size, mtime } = fs.statSync(path.join(BACKUP_DIR, name));
        return { name, size, createdAt: mtime.toISOString() };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  /** Empties part of the system after making a backup. There is no undo besides that backup. */
  async reset(scope, { by = null } = {}) {
    if (!Object.hasOwn(RESET, scope)) throw invalid(`Choose one of: ${RESET_SCOPES.join(", ")}.`);
    const { db, fleet } = this.core;
    const backup = await this.backup({ by, label: `before-reset-${scope}` });
    if (["all", "subscriptions", "tokens"].includes(scope)) await fleet.stopAll();
    const changes = db.transaction(() => {
      const deleted = Object.fromEntries(
        RESET[scope].map((table) => [table, db.run(`DELETE FROM ${table}`).changes]),
      );
      db.run(
        `UPDATE tokens SET state = 'available'
         WHERE state = 'assigned' AND id NOT IN (SELECT token_id FROM bots)`,
      );
      return deleted;
    });
    logger.warn(`Reset of ${scope} done, backup in ${backup.name}`, "System");
    this._log("System reset", by, { scope, backup: backup.name, changes });
    return { scope, backup, changes };
  }

  /** Once a day: a backup, and old rows out. */
  async maintain() {
    const today = new Date().toISOString().slice(0, 10);
    const daily = this.listBackups().filter((file) => file.name.includes(DAILY));
    if (!daily.some((file) => file.createdAt.startsWith(today))) {
      await this.backup({ label: DAILY });
      for (const file of daily.slice(DAILY_BACKUPS - 1)) {
        fs.rmSync(path.join(BACKUP_DIR, file.name), { force: true });
      }
    }
    this.core.audit.repository.prune(AUDIT_DAYS);
    this.core.player.pruneHistory();
  }

  /** The file of a backup, for a download. */
  backupFile(name) {
    if (!this.listBackups().some((file) => file.name === name)) throw notFound("No such backup.");
    return path.join(BACKUP_DIR, name);
  }

  _log(action, by, details) {
    this.core.audit.log({ category: "high", action, by, details });
  }
}
