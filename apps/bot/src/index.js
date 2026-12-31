/**
 * Main Controller Entry Point
 * Starts the Main Controller system
 */

import MainController from "./MainController.js";
import logger from "@umc/core/utils/logger.js";
import {
  failRegisteredMainController,
  registerMainController,
} from "@umc/core/runtime/ApplicationRuntime.js";
import { fileURLToPath } from "url";
import path from "path";

// ASCII Art Banner
const BANNER = `
╔═══════════════════════════════════════════════════════════════╗
║                                                               ║
║   ███╗   ███╗██╗   ██╗███████╗██╗ ██████╗                   ║
║   ████╗ ████║██║   ██║██╔════╝██║██╔════╝                   ║
║   ██╔████╔██║██║   ██║███████╗██║██║                         ║
║   ██║╚██╔╝██║██║   ██║╚════██║██║██║                         ║
║   ██║ ╚═╝ ██║╚██████╔╝███████║██║╚██████╗                   ║
║   ╚═╝     ╚═╝ ╚═════╝ ╚══════╝╚═╝ ╚═════╝                   ║
║                                                               ║
║    ██████╗ ██████╗ ███╗   ██╗████████╗██████╗  ██████╗      ║
║   ██╔════╝██╔═══██╗████╗  ██║╚══██╔══╝██╔══██╗██╔═══██╗     ║
║   ██║     ██║   ██║██╔██╗ ██║   ██║   ██████╔╝██║   ██║     ║
║   ██║     ██║   ██║██║╚██╗██║   ██║   ██╔══██╗██║   ██║     ║
║   ╚██████╗╚██████╔╝██║ ╚████║   ██║   ██║  ██║╚██████╔╝     ║
║    ╚═════╝ ╚═════╝ ╚═╝  ╚═══╝   ╚═╝   ╚═╝  ╚═╝ ╚═════╝      ║
║                                                               ║
║                 Main Controller v2.0.0                        ║
║            Multi-Server Music Bot Management                  ║
║                                                               ║
╚═══════════════════════════════════════════════════════════════╝
`;

/**
 * Main entry function
 */
export async function bootstrapMainController(options = {}) {
  const {
    showBanner = true,
    exposeGlobal = true,
  } = options;

  if (showBanner) {
    console.log(BANNER);
  }

  const mainController = new MainController();
  await mainController.initialize();
  registerMainController(mainController);

  if (exposeGlobal) {
    global.mainController = mainController;
  }

  logger.custom(
    "🎵",
    "System online and ready to manage music bots!",
    "Main",
  );

  return mainController;
}

const entryPath = process.argv[1]
  ? path.resolve(process.argv[1])
  : null;
const isDirectRun =
  entryPath !== null && fileURLToPath(import.meta.url) === entryPath;

if (isDirectRun) {
  bootstrapMainController().catch((error) => {
    failRegisteredMainController(error);
    logger.failure("Fatal error during startup", "Main", error);
    process.exit(1);
  });
}
