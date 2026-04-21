/**
 * Main Controller Entry Point
 * Starts the Main Controller system
 */

import MainController from "./MainController.js";
import logger from "../shared/utils/logger.js";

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
async function main() {
  try {
    // Display banner
    console.log(BANNER);

    // Create and initialize Main Controller
    const mainController = new MainController();
    await mainController.initialize();

    // Store instance globally for debugging
    global.mainController = mainController;

    logger.custom(
      "🎵",
      "System online and ready to manage music bots!",
      "Main",
    );
  } catch (error) {
    logger.failure("Fatal error during startup", "Main", error);
    process.exit(1);
  }
}

// Run main entry point
main();
