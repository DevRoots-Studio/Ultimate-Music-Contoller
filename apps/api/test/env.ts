/** Keeps tests away from the real settings, data and Discord. */
import os from "node:os";
import path from "node:path";

Object.assign(process.env, {
  UMC_SKIP_ENV_FILES: "1",
  UMC_DATA_DIR: path.join(os.tmpdir(), `umc-api-test-${process.pid}`),
  LOG_LEVEL: "error",
  TOKEN_ENCRYPTION_CURRENT_VERSION: "v1",
  TOKEN_ENCRYPTION_KEY_V1: Buffer.alloc(32, 7).toString("base64"),
});
for (const name of ["MAIN_CONTROLLER_TOKEN", "BOT_TOKEN", "OWNER_IDS"]) delete process.env[name];
