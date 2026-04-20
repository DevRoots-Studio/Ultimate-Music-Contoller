import path from "path";
import SQLiteService from "../../src/shared/database/SQLiteService.js";
import IntegrityService from "../../src/MainController/services/IntegrityService.js";

const dbName = process.env.SQLITE_DB_PATH
  ? path.basename(process.env.SQLITE_DB_PATH)
  : process.env.SQLITE_DB_NAME || "main.db";

async function main() {
  await SQLiteService.initialize(dbName);

  try {
    const integrityCheck = SQLiteService.all("PRAGMA integrity_check");
    const foreignKeyCheck = SQLiteService.all("PRAGMA foreign_key_check");
    const integrityService = new IntegrityService({});
    await integrityService.initialize();
    const applicationChecks = await integrityService.runAllChecks();

    const failedIntegrityCheck = integrityCheck.find(
      (row) => String(row.integrity_check || row[0] || "").toLowerCase() !== "ok",
    );

    if (failedIntegrityCheck) {
      throw new Error(
        `SQLite integrity_check failed: ${JSON.stringify(failedIntegrityCheck)}`,
      );
    }

    if (foreignKeyCheck.length > 0) {
      throw new Error(
        `SQLite foreign_key_check failed: ${JSON.stringify(foreignKeyCheck[0])}`,
      );
    }

    if (!applicationChecks.ok) {
      throw new Error(
        `Application integrity checks failed: ${JSON.stringify(applicationChecks.issues[0])}`,
      );
    }

    console.log("db-integrity-ok");
  } finally {
    SQLiteService.close();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
