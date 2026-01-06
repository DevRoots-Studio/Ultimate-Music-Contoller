/**
 * Sub-Controller Entry Point
 *
 * Usage: node src/SubController/index.js --serverId <ID> --token <TOKEN>
 */

import SubController from "./SubController.js";
import logger from "../shared/utils/logger.js";
import DatabaseService from "../shared/database/DatabaseService.js";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Parse arguments
const args = process.argv.slice(2);
const serverIdArg = args.find((arg) => arg.startsWith("--serverId="));
const tokenArg = args.find((arg) => arg.startsWith("--token="));

const serverId = serverIdArg
  ? serverIdArg.split("=")[1]
  : process.env.SERVER_ID;
const token = tokenArg ? tokenArg.split("=")[1] : process.env.BOT_TOKEN;

async function bootstrap() {
  console.clear();
  console.log(`
   _____       _         _____            _             _ _           
  / ____|     | |       / ____|          | |           | | |          
 | (___  _   _| |______| |     ___  _ __ | |_ _ __ ___ | | | ___ _ __ 
  \\___ \\| | | | '_ \\____| |    / _ \\| '_ \\| __| '__/ _ \\| | |/ _ \\ '__|
  ____) | |_| | |_) |  | |___| (_) | | | | |_| | | (_) | | |  __/ |   
 |_____/ \\__,_|_.__/    \\_____\\___/|_| |_|\\__|_|  \\___/|_|_|\\___|_|   
                                                                      
    `);

  if (!serverId) {
    logger.error(
      "Missing serverId. Usage: node src/SubController/index.js --serverId=<ID>",
      "Bootstrap"
    );
    process.exit(1);
  }

  try {
    // Initialize Database
    await DatabaseService.initialize();

    // Create and Initialize Sub-Controller
    const subController = new SubController(serverId, {
      token: token, // Optional, only if the sub-controller itself is a bot user
    });

    await subController.initialize();

    // Auto-start bots if configured to do so
    // For now, we wait for commands from MainController
    // usage: subController.startAllBots();

    // Handle process signals
    process.on("SIGINT", async () => {
      await subController.shutdown();
      process.exit(0);
    });
  } catch (error) {
    logger.error("Failed to start Sub-Controller", "Bootstrap", error);
    process.exit(1);
  }
}

bootstrap();
