/**
 * Application Entry Point
 * Routes to appropriate controller based on environment or config
 */

import { bootstrapSecurityEnvironment } from "./src/shared/security/KeyringProvider.js";

bootstrapSecurityEnvironment();

const { default: logger } = await import("./src/shared/utils/logger.js");

// Import controllers
await import("./src/MainController/index.js");

logger.info("Application started", "Index");
