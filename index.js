/**
 * Application Entry Point
 * Starts the integrated controller and API runtime in one process
 */

import { bootstrapSecurityEnvironment } from "./src/shared/security/KeyringProvider.js";
import { clearRegisteredApiApplication } from "./src/runtime/ApplicationRuntime.js";

bootstrapSecurityEnvironment();

const { default: logger } = await import("./src/shared/utils/logger.js");
const { bootstrapMainController } = await import("./src/MainController/index.js");
const { bootstrapApiServer } = await import("./src/api/src/main.ts");

async function main() {
  let mainController = null;
  let apiApp = null;

  try {
    mainController = await bootstrapMainController();
    apiApp = await bootstrapApiServer();
    mainController.registerShutdownHook(async () => {
      if (apiApp) {
        await apiApp.close();
        clearRegisteredApiApplication();
        apiApp = null;
      }
    });

    logger.info("Integrated controller and API runtime started", "Index");
  } catch (error) {
    logger.failure("Fatal error during startup", "Index", error);

    try {
      if (apiApp) {
        await apiApp.close();
      }
    } catch {}

    clearRegisteredApiApplication();

    if (mainController) {
      try {
        await mainController.shutdown();
      } catch {}
    }

    process.exit(1);
  }
}

await main();
