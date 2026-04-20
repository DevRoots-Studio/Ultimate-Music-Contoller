/**
 * Legacy standalone sub-controller entry point.
 * The production runtime now hosts the sub-controller locally inside MainController.
 */

import logger from "../shared/utils/logger.js";

async function bootstrap() {
  logger.error(
    "Standalone sub-controller bootstrap has been retired. Start the system through the Main Controller runtime instead.",
    "Bootstrap",
  );
  process.exit(1);
}

bootstrap();
