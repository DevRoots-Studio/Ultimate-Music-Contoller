/** Import this first. It keeps the simulator away from the real settings, data and Discord. */
import os from "node:os";
import path from "node:path";

process.env.UMC_SKIP_ENV_FILES = "1";
process.env.UMC_DATA_DIR = path.join(os.tmpdir(), `umc-simulator-${process.pid}`);
process.env.LOG_LEVEL ??= "error";
process.env.TOKEN_ENCRYPTION_CURRENT_VERSION = "v1";
process.env.TOKEN_ENCRYPTION_KEY_V1 = Buffer.alloc(32, 7).toString("base64");
for (const name of ["MAIN_CONTROLLER_TOKEN", "BOT_TOKEN", "OWNER_IDS"]) delete process.env[name];
