/** Copies the database to the backup folder. The system can keep running. */
import db from "../src/database/SQLiteService.js";

await db.initialize();
await db.backup("manual");
db.close();
