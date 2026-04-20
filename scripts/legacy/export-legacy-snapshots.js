import fs from "fs";
import path from "path";
import Database from "better-sqlite3";
import { fileURLToPath } from "url";

// Archived one-time helper retained for historical recovery work only.

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "../..");

const sourceDbPath = path.resolve(repoRoot, "database/sqlite/main.db");
const defaultOutputRoot = path.resolve(
  repoRoot,
  "artifacts/legacy-snapshots",
  buildTimestamp(),
);

const outputRoot = path.resolve(
  process.env.SNAPSHOT_OUTPUT_DIR || defaultOutputRoot,
);
const sqliteOutputDir = path.join(outputRoot, "sqlite");
const legacyJsonOutputDir = path.join(outputRoot, "legacy-json");

async function main() {
  ensureExists(sourceDbPath, "SQLite database not found");
  fs.mkdirSync(sqliteOutputDir, { recursive: true });
  fs.mkdirSync(legacyJsonOutputDir, { recursive: true });

  const db = new Database(sourceDbPath, {
    readonly: true,
    fileMustExist: true,
  });

  try {
    const sqliteBackupPath = path.join(sqliteOutputDir, "main.db");
    await db.backup(sqliteBackupPath);

    const tableCounts = collectTableCounts(db);
    const copiedJsonFiles = copyLegacyJsonSources();

    const manifest = {
      createdAt: new Date().toISOString(),
      sourceDbPath,
      sqliteBackupPath,
      copiedJsonFiles,
      tableCounts,
    };

    fs.writeFileSync(
      path.join(outputRoot, "manifest.json"),
      JSON.stringify(manifest, null, 2),
      "utf8",
    );

    console.log("legacy-snapshot-export-ok");
    console.log(outputRoot);
  } finally {
    db.close();
  }
}

function collectTableCounts(db) {
  const tables = db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    )
    .all()
    .map((row) => row.name);

  const counts = {};
  for (const tableName of tables) {
    const row = db.prepare(`SELECT COUNT(*) AS count FROM ${tableName}`).get();
    counts[tableName] = row?.count || 0;
  }

  return counts;
}

function copyLegacyJsonSources() {
  const copiedFiles = [];
  for (const sourceDir of getLegacyJsonSourceDirs()) {
    if (!fs.existsSync(sourceDir)) {
      continue;
    }

    const jsonFiles = fs
      .readdirSync(sourceDir)
      .filter((entry) => entry.toLowerCase().endsWith(".json"));

    for (const fileName of jsonFiles) {
      const sourcePath = path.join(sourceDir, fileName);
      const targetName = buildLegacyJsonTargetName(sourceDir, fileName);
      const targetPath = path.join(legacyJsonOutputDir, targetName);
      fs.copyFileSync(sourcePath, targetPath);
      copiedFiles.push({
        sourcePath,
        targetPath,
      });
    }
  }

  return copiedFiles;
}

function getLegacyJsonSourceDirs() {
  const dirs = [path.resolve(repoRoot, "database/data")];
  const externalDir = process.env.LEGACY_JSON_SNAPSHOT_DIR;
  if (externalDir) {
    dirs.push(path.resolve(externalDir));
  }

  return Array.from(new Set(dirs));
}

function buildLegacyJsonTargetName(sourceDir, fileName) {
  const rootDataDir = path.resolve(repoRoot, "database/data");
  if (path.resolve(sourceDir) === rootDataDir) {
    return fileName;
  }

  const safePrefix = path
    .basename(sourceDir)
    .replace(/[^a-zA-Z0-9._-]+/g, "_");
  return `${safePrefix}__${fileName}`;
}

function ensureExists(targetPath, message) {
  if (!fs.existsSync(targetPath)) {
    throw new Error(`${message}: ${targetPath}`);
  }
}

function buildTimestamp() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
