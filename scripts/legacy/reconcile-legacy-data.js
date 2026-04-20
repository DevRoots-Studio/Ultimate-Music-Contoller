import fs from "fs";
import path from "path";
import Database from "better-sqlite3";
import { fileURLToPath } from "url";

// Archived one-time helper retained for historical recovery work only.

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "../..");

const sqlitePath = path.resolve(repoRoot, "database/sqlite/main.db");
const legacySnapshotDir = path.resolve(
  process.env.LEGACY_JSON_SNAPSHOT_DIR || path.join(repoRoot, "database/data"),
);
const outputDir = path.resolve(
  process.env.RECONCILE_OUTPUT_DIR ||
    path.join(repoRoot, "artifacts/reconciliation", buildTimestamp()),
);

async function main() {
  ensureExists(sqlitePath, "SQLite database not found");
  fs.mkdirSync(outputDir, { recursive: true });

  const db = new Database(sqlitePath, {
    readonly: true,
    fileMustExist: true,
  });

  try {
    const report = {
      createdAt: new Date().toISOString(),
      sqlitePath,
      legacySnapshotDir,
      sourcesPresent: fs.existsSync(legacySnapshotDir),
      subscriptions: compareIds(
        loadLegacyFile("subscriptions.json"),
        buildSqlIdSet(db, "SELECT id FROM subscriptions", "id"),
        extractSubscriptionId,
      ),
      tokens: compareIds(
        loadLegacyFile("tokens.json"),
        buildSqlIdSet(db, "SELECT client_id FROM tokens", "client_id"),
        extractTokenId,
      ),
      licenseCodes: compareIds(
        loadLegacyFile("codes.json"),
        buildSqlIdSet(db, "SELECT code FROM license_codes", "code"),
        extractCodeId,
      ),
      configKeys: compareIds(
        loadLegacyFile("config.json"),
        new Set([
          ...buildSqlIdSet(db, "SELECT key FROM system_settings", "key"),
          ...buildSqlIdSet(db, "SELECT key FROM config", "key"),
        ]),
        extractConfigKey,
      ),
    };

    const reportPath = path.join(outputDir, "reconciliation-report.json");
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), "utf8");

    console.log("legacy-reconciliation-ok");
    console.log(reportPath);
  } finally {
    db.close();
  }
}

function compareIds(legacyData, sqliteIds, extractor) {
  const legacyEntries = normalizeLegacyEntries(legacyData);
  const seen = new Set();
  const missing = [];
  const ambiguous = [];

  for (const entry of legacyEntries) {
    const identifier = extractor(entry);
    if (!identifier) {
      ambiguous.push(entry.legacyKey || null);
      continue;
    }

    if (seen.has(identifier)) {
      continue;
    }
    seen.add(identifier);

    if (!sqliteIds.has(identifier)) {
      missing.push(identifier);
    }
  }

  return {
    legacyCount: legacyEntries.length,
    sqliteCount: sqliteIds.size,
    missingInSQLite: missing.sort(),
    ambiguousLegacyEntries: ambiguous.filter(Boolean).sort(),
  };
}

function normalizeLegacyEntries(data) {
  if (!data) return [];
  if (Array.isArray(data)) {
    return data.map((entry, index) => normalizeLegacyEntry(entry, `${index}`));
  }

  if (typeof data === "object") {
    return Object.entries(data).map(([legacyKey, entry]) =>
      normalizeLegacyEntry(entry, legacyKey),
    );
  }

  return [];
}

function normalizeLegacyEntry(entry, legacyKey) {
  if (entry && typeof entry === "object" && !Array.isArray(entry)) {
    return {
      legacyKey,
      ...entry,
    };
  }

  return {
    legacyKey,
    value: entry,
  };
}

function extractSubscriptionId(entry) {
  return sanitizeIdentifier(
    entry.id ||
      entry.subscriptionId ||
      entry.subscription_id ||
      entry.subId ||
      entry.legacyKey,
  );
}

function extractTokenId(entry) {
  return sanitizeIdentifier(
    entry.clientId ||
      entry.client_id ||
      entry.botId ||
      entry.bot_id ||
      entry.legacyKey,
  );
}

function extractCodeId(entry) {
  return sanitizeIdentifier(entry.code || entry.legacyKey);
}

function extractConfigKey(entry) {
  return sanitizeIdentifier(entry.key || entry.legacyKey);
}

function sanitizeIdentifier(value) {
  if (typeof value !== "string") {
    if (typeof value === "number") {
      return String(value);
    }
    return null;
  }

  const normalized = value.trim();
  return normalized === "" ? null : normalized;
}

function loadLegacyFile(fileName) {
  const filePath = path.join(legacySnapshotDir, fileName);
  if (!fs.existsSync(filePath)) {
    return null;
  }

  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function buildSqlIdSet(db, sql, column) {
  return new Set(
    db
      .prepare(sql)
      .all()
      .map((row) => row[column])
      .filter((value) => value !== null && value !== undefined)
      .map((value) => String(value)),
  );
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
