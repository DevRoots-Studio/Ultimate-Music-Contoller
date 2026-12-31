import chalk from "chalk";
import Config from "../config/config.js";
import RedactionService from "../security/RedactionService.js";

const LEVELS = { debug: 0, info: 1, warn: 2, error: 3 };
const PAINT = { debug: chalk.blue, info: chalk.green, warn: chalk.yellow, error: chalk.red };

/** Writes to the console with the time and the part of the system. Secrets are removed first. */
class Logger {
  constructor() {
    this.level = LEVELS[Config.LOGGING.LEVEL];
  }

  /** @param {string} message @param {string} [module] @param {unknown} [error] */
  debug(message, module, error) {
    this._write("debug", "DEBUG", message, module, error);
  }

  /** @param {string} message @param {string} [module] @param {unknown} [error] */
  info(message, module, error) {
    this._write("info", "INFO", message, module, error);
  }

  /** @param {string} message @param {string} [module] */
  success(message, module) {
    this._write("info", "OK", message, module);
  }

  /** @param {string} message @param {string} [module] @param {unknown} [error] */
  warn(message, module, error) {
    this._write("warn", "WARN", message, module, error);
  }

  /** @param {string} message @param {string} [module] @param {unknown} [error] */
  error(message, module, error) {
    this._write("error", "ERROR", message, module, error);
  }

  setLevel(level) {
    this.level = LEVELS[level] ?? this.level;
  }

  _write(level, label, message, module, error) {
    if (LEVELS[level] < this.level) return;
    const time = new Date().toISOString().replace("T", " ").slice(0, 19);
    const paint = Config.LOGGING.COLORS ? PAINT[level] : String;
    const dim = Config.LOGGING.COLORS ? chalk.gray : String;
    const line = `${dim(time)} ${paint(label.padEnd(5))} ${module ? dim(`${module}: `) : ""}${RedactionService.redactString(message)}`;
    const write = level === "error" ? console.error : level === "warn" ? console.warn : console.log;
    write(line);
    if (error) write(this._describe(RedactionService.redactValue(error)));
  }

  _describe(error) {
    if (!error?.stack) return JSON.stringify(error, null, 2);
    const code = error.code === undefined ? "" : ` (code ${error.code})`;
    const cause = error.cause ? `\nCaused by: ${this._describe(error.cause)}` : "";
    return `${error.stack}${code}${cause}`;
  }
}

export default new Logger();
