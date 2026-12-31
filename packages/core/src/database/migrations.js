import fs from "node:fs";
import path from "node:path";
import { MIGRATIONS_DIR } from "../paths.js";
import logger from "../utils/logger.js";

const NAME = "Migrations";
const CUTOVER = "017_schema_v2_cutover";
/** The first migration that is written for the V2 tables. Everything before it builds both. */
const FIRST_V2_MIGRATION = 19;

const V2_TABLES = [
  "system_settings",
  "subscriptions",
  "subscription_admins",
  "tokens",
  "bots",
  "bot_profiles",
  "license_codes",
  "license_usage",
  "audit_logs",
  "notifications",
];

const tableExists = (db, name) =>
  Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name));

const count = (db, table) => db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get().count;

/**
 * Brings the database to the current schema. Each file runs once.
 * @param {import("better-sqlite3").Database} db
 * @param {{ beforeFirst?: (() => Promise<unknown>) | null, directory?: string }} [options]
 *   `beforeFirst` runs before the first change to a database that already has data.
 */
export async function runMigrations(db, { beforeFirst = null, directory = MIGRATIONS_DIR } = {}) {
  const isNew = !tableExists(db, "migration_history");
  const done = new Set(
    isNew
      ? []
      : db
          .prepare("SELECT migration_name AS name FROM migration_history")
          .all()
          .map((row) => row.name),
  );
  const pending = fs
    .readdirSync(directory)
    .filter((file) => file.endsWith(".sql"))
    .sort()
    .filter((file) => !done.has(file.slice(0, -4)));
  if (pending.length === 0 && done.has(CUTOVER)) return;

  if (!isNew && beforeFirst) await beforeFirst();

  let onV2 = done.has(CUTOVER);
  for (const file of pending) {
    if (!onV2 && Number.parseInt(file, 10) >= FIRST_V2_MIGRATION) {
      cutOver(db);
      onV2 = true;
    }
    apply(db, file.slice(0, -4), fs.readFileSync(path.join(directory, file), "utf8"));
  }
  if (!onV2) cutOver(db);
  logger.info(`Applied ${pending.length} migration(s)`, NAME);
}

function apply(db, name, sql) {
  // The older files that rebuild tables turn foreign keys off, which only works outside a
  // transaction, and open their own.
  const managesItself = /^\s*(BEGIN|PRAGMA\s+foreign_keys)/im.test(sql);
  const run = () => {
    db.exec(sql);
    db.prepare(
      "INSERT OR IGNORE INTO migration_history (migration_name, executed_at) VALUES (?, datetime('now'))",
    ).run(name);
  };
  try {
    if (managesItself) run();
    else db.transaction(run)();
  } catch (error) {
    if (db.inTransaction) db.exec("ROLLBACK");
    db.pragma("foreign_keys = ON");
    throw new Error(`Migration ${name} failed: ${error.message}`, { cause: error });
  }
  if (db.pragma("foreign_keys", { simple: true }) !== 1) db.pragma("foreign_keys = ON");
}

/** Makes the V2 tables the live ones. A database without data needs nothing copied. */
function cutOver(db) {
  const filled = ["subscriptions", "tokens", "bots", "license_codes"].filter(
    (table) => count(db, table) > 0,
  );
  if (filled.length > 0) {
    throw new Error(
      `This database still uses the first schema and has data (${filled.join(", ")}). ` +
        "Version 2 of this project can convert it: check out commit 6461186, run scripts/db/backfill-v2-schema.js and scripts/db/cutover-v2-schema.js there, then start this version.",
    );
  }
  db.transaction(() => {
    db.exec(
      `INSERT OR IGNORE INTO system_settings_v2 (key, value_text, updated_at)
       SELECT key, value_text, updated_at FROM system_settings`,
    );
    db.pragma("defer_foreign_keys = ON");
    for (const table of [...V2_TABLES].reverse()) db.exec(`DROP TABLE ${table}`);
    for (const table of V2_TABLES) db.exec(`ALTER TABLE ${table}_v2 RENAME TO ${table}`);
    db.prepare(
      "INSERT OR IGNORE INTO migration_history (migration_name, executed_at) VALUES (?, datetime('now'))",
    ).run(CUTOVER);
  })();
}
