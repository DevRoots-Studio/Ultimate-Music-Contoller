/**
 * Logger Utility
 * Centralized logging system with levels and colors
 */

import chalk from "chalk";
import { LOG_LEVELS } from "./constants.js";
import Config from "../../config/config.js";

class Logger {
  constructor() {
    this.level =
      LOG_LEVELS[Config.LOGGING.LEVEL.toUpperCase()] || LOG_LEVELS.INFO;
    this.useColors = Config.LOGGING.COLORS;
    this.useTimestamp = Config.LOGGING.TIMESTAMP;
  }

  /**
   * Get formatted timestamp
   */
  _getTimestamp() {
    if (!this.useTimestamp) return "";

    const now = new Date();
    const time = now.toLocaleTimeString("en-US", { hour12: false });
    const date = now.toLocaleDateString("en-US");

    return this.useColors
      ? chalk.gray(`[${date} ${time}]`)
      : `[${date} ${time}]`;
  }

  /**
   * Format log prefix
   */
  _formatPrefix(level, module = "") {
    const timestamp = this._getTimestamp();
    const moduleStr = module ? ` [${module}]` : "";

    if (!this.useColors) {
      return `${timestamp} [${level}]${moduleStr}`;
    }

    const colorMap = {
      DEBUG: chalk.blue,
      INFO: chalk.green,
      WARN: chalk.yellow,
      ERROR: chalk.red,
    };

    const colorFn = colorMap[level] || chalk.white;
    return `${timestamp} ${colorFn(`[${level}]`)}${chalk.cyan(moduleStr)}`;
  }

  /**
   * Log debug message
   */
  debug(message, module = "") {
    if (this.level <= LOG_LEVELS.DEBUG) {
      console.log(`${this._formatPrefix("DEBUG", module)} ${message}`);
    }
  }

  /**
   * Log info message
   */
  info(message, module = "", error = null) {
    if (this.level <= LOG_LEVELS.INFO) {
      console.log(`${this._formatPrefix("INFO", module)} ${message}`);
      if (error) {
        console.log(error);
      }
    }
  }

  /**
   * Log warning message
   */
  warn(message, module = "", error = null) {
    if (this.level <= LOG_LEVELS.WARN) {
      console.warn(`${this._formatPrefix("WARN", module)} ${message}`);
      if (error) {
        console.warn(error);
      }
    }
  }

  /**
   * Log error message
   */
  error(message, module = "", error = null) {
    if (this.level <= LOG_LEVELS.ERROR) {
      console.error(`${this._formatPrefix("ERROR", module)} ${message}`);
      if (error) {
        console.error(error);
      }
    }
  }

  /**
   * Log success message (always info level)
   */
  success(message, module = "") {
    if (this.level <= LOG_LEVELS.INFO) {
      const prefix = this.useColors
        ? `${this._getTimestamp()} ${chalk.green.bold("[✓]")}${chalk.cyan(
            module ? ` [${module}]` : "",
          )}`
        : `${this._getTimestamp()} [SUCCESS]${module ? ` [${module}]` : ""}`;
      console.log(`${prefix} ${message}`);
    }
  }

  /**
   * Log failure message (always error level)
   */
  failure(message, module = "", error = null) {
    if (this.level <= LOG_LEVELS.ERROR) {
      const prefix = this.useColors
        ? `${this._getTimestamp()} ${chalk.red.bold("[✗]")}${chalk.cyan(
            module ? ` [${module}]` : "",
          )}`
        : `${this._getTimestamp()} [FAILURE]${module ? ` [${module}]` : ""}`;
      console.error(`${prefix} ${message}`);
      if (error) {
        console.error(error);
      }
    }
  }

  /**
   * Log with custom emoji
   */
  custom(emoji, message, module = "") {
    if (this.level <= LOG_LEVELS.INFO) {
      const prefix = this.useColors
        ? `${this._getTimestamp()} ${emoji}${chalk.cyan(
            module ? ` [${module}]` : "",
          )}`
        : `${this._getTimestamp()} ${emoji}${module ? ` [${module}]` : ""}`;
      console.log(`${prefix} ${message}`);
    }
  }

  /**
   * Set log level dynamically
   */
  setLevel(level) {
    if (LOG_LEVELS[level.toUpperCase()] !== undefined) {
      this.level = LOG_LEVELS[level.toUpperCase()];
    }
  }
}

// Export singleton instance
export default new Logger();
