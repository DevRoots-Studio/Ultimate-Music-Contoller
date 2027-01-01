/** Starts everything in one process: the controller, the music bots and the API. */
import { parseArgs } from "node:util";
import { Core } from "@umc/core/Core.js";
import KeyringProvider from "@umc/core/security/KeyringProvider.js";
import { withTimeout } from "@umc/core/utils/helpers.js";
import logger from "@umc/core/utils/logger.js";
import { Fleet } from "@umc/player/Fleet.js";
import { Controller } from "./Controller.js";

const STOP_MS = 20_000;

const { values: options } = parseArgs({
  options: { "no-api": { type: "boolean", default: false } },
});

/** Closed in the opposite order. */
const running = [];
let isStopping = false;

async function stop(code = 0) {
  if (isStopping) return;
  isStopping = true;
  logger.info("Shutting down", "Main");
  try {
    await withTimeout(
      (async () => {
        for (const [name, close] of running.toReversed()) {
          await close().catch((error) => logger.error(`${name} didn't close`, "Main", error));
        }
      })(),
      STOP_MS,
      "Shutting down took too long",
    );
  } catch (error) {
    logger.error(error.message, "Main");
    process.exit(1);
  }
  logger.info("Everything is closed", "Main");
  process.exit(code);
}

for (const signal of ["SIGINT", "SIGTERM", "SIGBREAK"]) process.on(signal, () => void stop());
// One broken promise must not silence the music of everyone else.
process.on("unhandledRejection", (error) => logger.error("Unhandled rejection", "Main", error));
process.on("uncaughtException", (error) => {
  logger.error("Uncaught exception", "Main", error);
  void stop(1);
});

try {
  const token = KeyringProvider.getOptionalSecret("MAIN_CONTROLLER_TOKEN", "BOT_TOKEN");
  if (!token) throw new Error("Set MAIN_CONTROLLER_TOKEN in .env to the controller's bot token.");

  const core = await new Core().open();
  running.push(["Core", () => core.close()]);
  core.fleet = new Fleet(core);
  if (core.settings.ownerIds.length === 0) {
    logger.warn("Nobody can use /system. Set OWNER_IDS in .env to your Discord user ID.", "Main");
  }

  const controller = new Controller(core);
  running.push(["Controller", () => controller.stop()]);
  await controller.start(token);

  if (!options["no-api"]) {
    const { startApi } = await import("@umc/api");
    const api = await startApi(core);
    running.push(["API", () => api.close()]);
  }

  core.startJobs();
  await core.fleet.startAll();
} catch (error) {
  logger.error("The start failed", "Main", error);
  await stop(1);
}
