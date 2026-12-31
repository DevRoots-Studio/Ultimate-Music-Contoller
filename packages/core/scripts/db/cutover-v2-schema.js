import fs from "fs";
import path from "path";
import Database from "better-sqlite3";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "../..");

const dbPath = path.resolve(
  process.env.SQLITE_DB_PATH || path.join(repoRoot, "database/sqlite/main.db"),
);

const REQUIRED_CONFIRMATION = "YES";
const CUTOVER_TIMESTAMP = new Date().toISOString().replace(/[^0-9]/g, "");

const CUTOVER_PAIRS = [
  ["system_settings", "system_settings_v2"],
  ["subscriptions", "subscriptions_v2"],
  ["subscription_admins", "subscription_admins_v2"],
  ["tokens", "tokens_v2"],
  ["bots", "bots_v2"],
  ["bot_profiles", "bot_profiles_v2"],
  ["license_codes", "license_codes_v2"],
  ["license_usage", "license_usage_v2"],
  ["audit_logs", "audit_logs_v2"],
  ["notifications", "notifications_v2"],
];

function main() {
  ensureExists(dbPath, "SQLite database not found");
  ensureConfirmed();

  const db = new Database(dbPath, {
    fileMustExist: true,
  });

  try {
    db.pragma("foreign_keys = ON");
    assertCutoverReady(db);
    const summary = db.transaction(() => executeCutover(db))();

    console.log("v2-cutover-ok");
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    db.close();
  }
}

function executeCutover(db) {
  for (const [liveName, stagedName] of CUTOVER_PAIRS) {
    const backupName = buildLegacyBackupName(liveName);
    db.prepare(`ALTER TABLE ${liveName} RENAME TO ${backupName}`).run();
    db.prepare(`ALTER TABLE ${stagedName} RENAME TO ${liveName}`).run();
  }

  db.prepare(
    "INSERT OR IGNORE INTO migration_history (migration_name, executed_at) VALUES (?, datetime('now'))",
  ).run("017_schema_v2_cutover");

  return {
    cutoverTimestamp: CUTOVER_TIMESTAMP,
    renamedTables: CUTOVER_PAIRS.map(([liveName]) => ({
      liveName,
      backupName: buildLegacyBackupName(liveName),
    })),
  };
}

function assertCutoverReady(db) {
  const tableNames = new Set(
    db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all()
      .map((row) => row.name),
  );

  for (const [liveName, stagedName] of CUTOVER_PAIRS) {
    if (!tableNames.has(liveName)) {
      throw new Error(`Missing live table: ${liveName}`);
    }
    if (!tableNames.has(stagedName)) {
      throw new Error(`Missing staged table: ${stagedName}`);
    }

    const backupName = buildLegacyBackupName(liveName);
    if (tableNames.has(backupName)) {
      throw new Error(`Backup table already exists: ${backupName}`);
    }
  }

  const countChecks = [
    ["subscriptions", "subscriptions_v2"],
    ["bots", "bots_v2"],
    ["tokens", "tokens_v2"],
    ["license_codes", "license_codes_v2"],
  ];

  for (const [liveName, stagedName] of countChecks) {
    const liveCount = getCount(db, liveName);
    const stagedCount = getCount(db, stagedName);
    if (stagedCount < liveCount) {
      throw new Error(
        `Staged table ${stagedName} has fewer rows than ${liveName} (${stagedCount} < ${liveCount})`,
      );
    }
  }

  const foreignKeyViolations = db.prepare("PRAGMA foreign_key_check").all();
  if (foreignKeyViolations.length > 0) {
    throw new Error(
      `Foreign key violations detected before cutover: ${JSON.stringify(foreignKeyViolations[0])}`,
    );
  }
}

function getCount(db, tableName) {
  return db.prepare(`SELECT COUNT(*) AS count FROM ${tableName}`).get().count;
}

function buildLegacyBackupName(liveName) {
  return `${liveName}__legacy_${CUTOVER_TIMESTAMP}`;
}

function ensureConfirmed() {
  if (process.env.CONFIRM_V2_CUTOVER !== REQUIRED_CONFIRMATION) {
    throw new Error(
      `Refusing schema cutover without CONFIRM_V2_CUTOVER=${REQUIRED_CONFIRMATION}`,
    );
  }
}

function ensureExists(targetPath, message) {
  if (!fs.existsSync(targetPath)) {
    throw new Error(`${message}: ${targetPath}`);
  }
}

main();
