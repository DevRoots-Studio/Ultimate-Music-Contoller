/**
 * Application Entry Point
 * Routes to appropriate controller based on environment or config
 */

import logger from "./src/shared/utils/logger.js";

// Import controllers
import "./src/MainController/index.js";

logger.info("Application started", "Index");
