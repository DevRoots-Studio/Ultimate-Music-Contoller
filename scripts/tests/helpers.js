import assert from "node:assert/strict";
import fs from "fs";
import path from "path";
import SQLiteService from "../../src/shared/database/SQLiteService.js";

export function applyTestEncryptionEnv() {
  process.env.TOKEN_ENCRYPTION_CURRENT_VERSION = "v1";
  process.env.TOKEN_ENCRYPTION_KEY_V1 = Buffer.alloc(32, 7).toString("base64");
}

export async function createTempDatabase(prefix) {
  const dbName = `${prefix}-${Date.now()}.db`;
  const dbPath = path.resolve("database/sqlite", dbName);
  await SQLiteService.initialize(dbName);
  return { dbName, dbPath };
}

export function cleanupTempDatabase(dbPath) {
  SQLiteService.close();

  for (const suffix of ["", "-wal", "-shm"]) {
    const candidate = `${dbPath}${suffix}`;
    if (fs.existsSync(candidate)) {
      fs.unlinkSync(candidate);
    }
  }
}

export function createAuditManagerStub() {
  const calls = [];
  return {
    calls,
    async log(payload) {
      calls.push(payload);
    },
  };
}

export function assertSingleIssue(value, message) {
  assert.equal(value.length, 1, message);
}
