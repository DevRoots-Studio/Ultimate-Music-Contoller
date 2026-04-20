import DatabaseService from "../database/DatabaseService.js";
import logger from "../utils/logger.js";

class LegacySecretSanitizer {
  async scrubControllerToken() {
    try {
      const persistedToken = await DatabaseService.get("config", "token");
      if (typeof persistedToken !== "string" || persistedToken.trim() === "") {
        return false;
      }

      await DatabaseService.set("config", "token", "");
      logger.warn(
        "Removed persisted controller token from legacy JSON config storage",
        "LegacySecretSanitizer",
      );
      return true;
    } catch (error) {
      logger.error(
        "Failed to scrub legacy controller token",
        "LegacySecretSanitizer",
        error,
      );
      throw error;
    }
  }
}

export default new LegacySecretSanitizer();
