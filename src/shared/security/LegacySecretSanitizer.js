import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import logger from "../utils/logger.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export class LegacySecretSanitizer {
  constructor(options = {}) {
    this.legacyConfigPath =
      options.legacyConfigPath ||
      path.resolve(__dirname, "../../../database/data/config.json");
  }

  async scrubControllerToken() {
    try {
      if (!fs.existsSync(this.legacyConfigPath)) {
        return false;
      }

      const rawConfig = fs.readFileSync(this.legacyConfigPath, "utf8");
      const config = JSON.parse(rawConfig);
      const persistedToken = config?.token;
      if (typeof persistedToken !== "string" || persistedToken.trim() === "") {
        return false;
      }

      fs.writeFileSync(
        this.legacyConfigPath,
        `${JSON.stringify({ ...config, token: "" }, null, 2)}\n`,
        "utf8",
      );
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
