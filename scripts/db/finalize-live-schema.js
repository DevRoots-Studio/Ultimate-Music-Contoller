import fs from "fs";
import path from "path";
import Database from "better-sqlite3";
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "../..");
const dbPath = path.resolve(
  process.env.SQLITE_DB_PATH || path.join(repoRoot, "database/sqlite/main.db"),
);
const REQUIRED_CONFIRMATION = "YES";

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});

async function main() {
  ensureConfirmed();
  ensureExists(dbPath, "SQLite database not found");

  const backupPath = await createBackup(dbPath);
  runNodeScript("backfill-v2-schema.js", {
    SQLITE_DB_PATH: dbPath,
  });
  runNodeScript("cutover-v2-schema.js", {
    SQLITE_DB_PATH: dbPath,
    CONFIRM_V2_CUTOVER: "YES",
  });
  runNodeScript("../validate/db-integrity.js", {
    SQLITE_DB_NAME: path.basename(dbPath),
  });

  console.log("db-finalize-live-schema-ok");
  console.log(backupPath);
}

async function createBackup(targetDbPath) {
  const backupDir = path.resolve(repoRoot, "database/backups");
  fs.mkdirSync(backupDir, { recursive: true });

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupPath = path.join(backupDir, `pre-finalize-${timestamp}.db`);
  const db = new Database(targetDbPath, { fileMustExist: true });

  try {
    db.pragma("foreign_keys = ON");
    await db.backup(backupPath);
    return backupPath;
  } finally {
    db.close();
  }
}

function runNodeScript(scriptName, extraEnv = {}) {
  const scriptPath = path.resolve(__dirname, scriptName);
  const result = spawnSync(process.execPath, [scriptPath], {
    cwd: repoRoot,
    stdio: "inherit",
    env: {
      ...process.env,
      ...extraEnv,
    },
  });

  if (result.status !== 0) {
    throw new Error(`Script failed: ${path.relative(repoRoot, scriptPath)}`);
  }
}

function ensureConfirmed() {
  if (process.env.CONFIRM_DB_FINALIZE !== REQUIRED_CONFIRMATION) {
    throw new Error(
      `Refusing live schema finalization without CONFIRM_DB_FINALIZE=${REQUIRED_CONFIRMATION}`,
    );
  }
}

function ensureExists(targetPath, message) {
  if (!fs.existsSync(targetPath)) {
    throw new Error(`${message}: ${targetPath}`);
  }
}
