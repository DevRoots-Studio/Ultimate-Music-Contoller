import path from "node:path";
import { fileURLToPath } from "node:url";
import { Core } from "@umc/core/Core.js";
import logger from "@umc/core/utils/logger.js";
import { createApp } from "./app.js";
import { readConfig } from "./config.js";

/**
 * Starts the API for a core that is already open. The controller does this, so that the dashboard
 * and Discord show the same bots.
 */
export async function startApi(core: Core, environment = process.env) {
  const config = readConfig(environment);
  const app = await createApp(core, config);
  await app.listen(config.port, config.host);
  logger.success(`API on ${config.publicUrl}/api/v1`, "API");
  if (config.isMockLogin) {
    logger.warn("API_AUTH_MOCK_DISCORD is on: anyone can sign in as anyone.", "API");
  }
  if (config.host !== "127.0.0.1" && !config.isSecure) {
    logger.warn("The API is open to the network without HTTPS. Set API_PUBLIC_URL.", "API");
  }
  return app;
}

/** On its own the API can manage everything except bots that run, which need the controller. */
async function main() {
  const core = await new Core().open();
  const app = await startApi(core);
  const stop = async () => {
    await app.close();
    await core.close();
    process.exit(0);
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((error: unknown) => {
    logger.error("The API didn't start", "API", error);
    process.exit(1);
  });
}
