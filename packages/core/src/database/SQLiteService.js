import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import Config from "../config/config.js";
import { BACKUP_DIR, DATABASE_DIR } from "../paths.js";
import logger from "../utils/logger.js";
import { runMigrations } from "./migrations.js";

const NAME = "SQLiteService";
const MAX_STATEMENTS = 400;

/** The one connection to the database. better-sqlite3 is synchronous, so no query interleaves. */
export class SQLiteService {
  constructor() {
    this.db = null;
    this.dbPath = null;
    this.initialized = false;
    this.statements = new Map();
  }

  /** @param {string} [file] a file name inside the data folder, or ":memory:" */
  async initialize(file = "main.db") {
    if (this.initialized) return;

    const inMemory = file === ":memory:";
    if (!inMemory) fs.mkdirSync(DATABASE_DIR, { recursive: true });
    this.dbPath = inMemory ? file : path.join(DATABASE_DIR, file);

    const db = new Database(this.dbPath, {
      verbose: Config.LOGGING.SQL_VERBOSE ? (sql) => logger.debug(String(sql), NAME) : undefined,
    });
    try {
      db.pragma("journal_mode = WAL");
      db.pragma("synchronous = NORMAL");
      db.pragma("busy_timeout = 5000");
      db.pragma("foreign_keys = ON");
      this.db = db;
      await runMigrations(db, {
        beforeFirst: inMemory ? null : () => this.backup("pre-migration"),
      });
    } catch (error) {
      this.db = null;
      db.close();
      throw error;
    }
    this.initialized = true;
    logger.success(`Database ready: ${path.basename(this.dbPath)}`, NAME);
  }

  all(sql, params = []) {
    return this._statement(sql).all(...params);
  }

  /** The first row, or null. */
  get(sql, params = []) {
    return this._statement(sql).get(...params) ?? null;
  }

  run(sql, params = []) {
    return this._statement(sql).run(...params);
  }

  /**
   * Runs `work` as one unit: everything is saved, or nothing when it throws. `work` can't be async.
   * Takes the write lock at the start, so reads inside it stay true until it ends.
   */
  transaction(work) {
    const db = this.getConnection();
    // Inside another transaction this becomes a savepoint, which can't be "immediate".
    return db.inTransaction ? db.transaction(work)() : db.transaction(work).immediate();
  }

  tableExists(name) {
    return Boolean(
      this.get("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", [name]),
    );
  }

  /**
   * Copies the whole database into the backup folder while it stays in use.
   * @param {string} label becomes part of the file name
   * @returns {Promise<string>} the path of the copy
   */
  async backup(label = "manual") {
    if (!this.db) throw new Error("The database isn't open.");
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const safeLabel = String(label).replace(/[^a-z0-9_-]/gi, "_");
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const target = path.join(BACKUP_DIR, `${safeLabel}-${stamp}.sqlite`);
    await this.db.backup(target);
    logger.success(`Database backed up to ${target}`, NAME);
    return target;
  }

  close() {
    if (!this.db) return;
    this.statements.clear();
    try {
      this.db.pragma("optimize");
      this.db.close();
    } finally {
      this.db = null;
      this.initialized = false;
    }
    logger.info("Database closed", NAME);
  }

  getConnection() {
    if (!this.db) throw new Error("The database isn't open. Call initialize() first.");
    return this.db;
  }

  _statement(sql) {
    const db = this.getConnection();
    let statement = this.statements.get(sql);
    if (!statement) {
      if (this.statements.size >= MAX_STATEMENTS) this.statements.clear();
      statement = db.prepare(sql);
      this.statements.set(sql, statement);
    }
    return statement;
  }
}

export default new SQLiteService();
