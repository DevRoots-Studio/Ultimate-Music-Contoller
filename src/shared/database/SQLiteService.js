/**
 * SQLite Database Service
 * Modern SQLite wrapper using better-sqlite3 for the multi-bot subscription system
 */

import Database from "better-sqlite3";
import path from "path";
import { fileURLToPath } from "url";
import { dirname } from "path";
import fs from "fs";
import logger from "../utils/logger.js";
import Config from "../../config/config.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

class SQLiteService {
  constructor() {
    this.db = null;
    this.initialized = false;
    this.dbPath = null;
  }

  /**
   * Initialize the SQLite database connection
   * @param {string} dbName - Database file name (default: 'main.db')
   */
  async initialize(dbName = "main.db") {
    if (this.initialized) {
      logger.warn("SQLite already initialized", "SQLiteService");
      return;
    }

    try {
      // Ensure database directory exists
      const dbDir = path.resolve(__dirname, "../../../database/sqlite");
      if (!fs.existsSync(dbDir)) {
        fs.mkdirSync(dbDir, { recursive: true });
        logger.info(`Created database directory: ${dbDir}`, "SQLiteService");
      }

      this.dbPath = path.join(dbDir, dbName);
      logger.debug(`Database path: ${this.dbPath}`, "SQLiteService");

      // Create database connection
      // Use centralized logger for SQL statements when `Config.LOGGING.SQL_VERBOSE` is true
      const verboseFn =
        Config.LOGGING?.SQL_VERBOSE === true
          ? (sql) => logger.debug(sql, "SQLiteService")
          : null;

      this.db = new Database(this.dbPath, {
        verbose: verboseFn,
      });

      // Enable WAL mode for better concurrency
      this.db.pragma("journal_mode = WAL");

      // Enforce foreign-key support before any migration or runtime write.
      this._requirePragma("foreign_keys", "ON");

      // Set busy timeout to 5 seconds
      this.db.pragma("busy_timeout = 5000");

      this.initialized = true;
      logger.success(`SQLite database initialized: ${dbName}`, "SQLiteService");

      // Run migrations if needed
      await this.runMigrations();
    } catch (error) {
      logger.error(
        "Failed to initialize SQLite database",
        "SQLiteService",
        error,
      );
      throw error;
    }
  }

  /**
   * Run database migrations
   */
  async runMigrations() {
    try {
      this._assertForeignKeysEnabled();

      const migrationsDir = path.resolve(
        __dirname,
        "../../../database/migrations",
      );

      // Check if migrations directory exists
      if (!fs.existsSync(migrationsDir)) {
        logger.warn(
          "Migrations directory not found, skipping",
          "SQLiteService",
        );
        return;
      }

      // Get all .sql migration files
      const migrationFiles = fs
        .readdirSync(migrationsDir)
        .filter((file) => file.endsWith(".sql"))
        .sort();

      logger.info(
        `Found ${migrationFiles.length} migration files`,
        "SQLiteService",
      );

      for (const file of migrationFiles) {
        const migrationName = file.replace(".sql", "");

        // Check if migration already ran
        try {
          const alreadyRan = this.db
            .prepare("SELECT * FROM migration_history WHERE migration_name = ?")
            .get(migrationName);

          if (alreadyRan) {
            logger.debug(
              `Migration ${migrationName} already ran`,
              "SQLiteService",
            );
            continue;
          }
        } catch (error) {
          // migration_history table doesn't exist yet, continue
          logger.debug(
            "migration_history table not yet created",
            "SQLiteService",
          );
        }

        // Read and execute migration
        const migrationPath = path.join(migrationsDir, file);
        const migrationSQL = fs.readFileSync(migrationPath, "utf-8");

        logger.info(`Running migration: ${migrationName}`, "SQLiteService");

        // Execute the migration SQL
        this.db.exec(migrationSQL);
        this._assertForeignKeysEnabled();

        logger.success(`Migration ${migrationName} completed`, "SQLiteService");
      }
    } catch (error) {
      logger.error("Migration failed", "SQLiteService", error);
      throw error;
    }
  }

  /**
   * Execute a query and return all results
   * @param {string} sql - SQL query
   * @param {Array} params - Query parameters
   * @returns {Array} Query results
   */
  all(sql, params = []) {
    this.checkInitialized();
    try {
      const stmt = this.db.prepare(sql);
      return stmt.all(...params);
    } catch (error) {
      logger.error(`Query failed: ${sql}`, "SQLiteService", error);
      throw error;
    }
  }

  /**
   * Execute a query and return first result
   * @param {string} sql - SQL query
   * @param {Array} params - Query parameters
   * @returns {Object|null} First result or null
   */
  get(sql, params = []) {
    this.checkInitialized();
    try {
      const stmt = this.db.prepare(sql);
      return stmt.get(...params) || null;
    } catch (error) {
      logger.error(`Query failed: ${sql}`, "SQLiteService", error);
      throw error;
    }
  }

  /**
   * Execute an INSERT, UPDATE, or DELETE query
   * @param {string} sql - SQL query
   * @param {Array} params - Query parameters
   * @returns {Object} Result with changes, lastInsertRowid
   */
  run(sql, params = []) {
    this.checkInitialized();
    try {
      const stmt = this.db.prepare(sql);
      return stmt.run(...params);
    } catch (error) {
      logger.error(`Query failed: ${sql}`, "SQLiteService", error);
      throw error;
    }
  }

  /**
   * Execute multiple statements in a transaction
   * @param {Function} callback - Function containing database operations
   * @returns {*} Result of the callback
   */
  transaction(callback) {
    this.checkInitialized();
    try {
      const transaction = this.db.transaction(callback);
      return transaction();
    } catch (error) {
      logger.error("Transaction failed", "SQLiteService", error);
      throw error;
    }
  }

  /**
   * Prepare a statement for repeated execution
   * @param {string} sql - SQL query
   * @returns {Statement} Prepared statement
   */
  prepare(sql) {
    this.checkInitialized();
    return this.db.prepare(sql);
  }

  /**
   * Execute raw SQL (multiple statements)
   * @param {string} sql - SQL statements
   */
  exec(sql) {
    this.checkInitialized();
    try {
      return this.db.exec(sql);
    } catch (error) {
      logger.error("Exec failed", "SQLiteService", error);
      throw error;
    }
  }

  /**
   * Get list of all tables
   * @returns {Array} Table names
   */
  getTables() {
    const tables = this.all(
      "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name",
    );
    return tables.map((t) => t.name);
  }

  /**
   * Get table schema
   * @param {string} tableName - Table name
   * @returns {Array} Column information
   */
  getTableSchema(tableName) {
    return this.all(`PRAGMA table_info(${tableName})`);
  }

  /**
   * Check if table exists
   * @param {string} tableName - Table name
   * @returns {boolean} True if table exists
   */
  tableExists(tableName) {
    const result = this.get(
      "SELECT name FROM sqlite_master WHERE type='table' AND name=?",
      [tableName],
    );
    return !!result;
  }

  /**
   * Get database statistics
   * @returns {Object} Database stats
   */
  getStats() {
    this.checkInitialized();
    const tables = this.getTables();
    const stats = {
      path: this.dbPath,
      size: fs.statSync(this.dbPath).size,
      tables: {},
      totalRows: 0,
    };

    for (const table of tables) {
      if (table === "sqlite_sequence" || table === "migration_history")
        continue;

      const count = this.get(`SELECT COUNT(*) as count FROM ${table}`);
      stats.tables[table] = count.count;
      stats.totalRows += count.count;
    }

    return stats;
  }

  /**
   * Backup database to file
   * @param {string} backupPath - Path for backup file
   */
  backup(backupPath) {
    this.checkInitialized();
    try {
      const backupDb = new Database(backupPath);
      this.db.backup(backupDb);
      backupDb.close();
      logger.success(`Database backed up to: ${backupPath}`, "SQLiteService");
    } catch (error) {
      logger.error("Backup failed", "SQLiteService", error);
      throw error;
    }
  }

  /**
   * Vacuum database (optimize and compact)
   */
  vacuum() {
    this.checkInitialized();
    try {
      this.db.exec("VACUUM");
      logger.success("Database vacuumed successfully", "SQLiteService");
    } catch (error) {
      logger.error("Vacuum failed", "SQLiteService", error);
      throw error;
    }
  }

  /**
   * Get configuration value
   * @param {string} key - Config key
   * @returns {string|null} Config value
   */
  getConfig(key) {
    const result = this.get("SELECT value FROM config WHERE key = ?", [key]);
    return result ? result.value : null;
  }

  /**
   * Set configuration value
   * @param {string} key - Config key
   * @param {string} value - Config value
   */
  setConfig(key, value) {
    this.run(
      `INSERT INTO config (key, value, updated_at) VALUES (?, ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = ?, updated_at = datetime('now')`,
      [key, value, value],
    );
  }

  /**
   * Log to database
   * @param {string} level - Log level (debug, info, warn, error)
   * @param {string} component - Component name
   * @param {string} message - Log message
   * @param {Object} data - Additional data
   */
  log(level, component, message, data = null) {
    try {
      this.run(
        `INSERT INTO logs (timestamp, level, component, message, data)
         VALUES (datetime('now'), ?, ?, ?, ?)`,
        [level, component, message, data ? JSON.stringify(data) : null],
      );
    } catch (error) {
      // Don't throw on log errors
      console.error("Failed to write log to database:", error);
    }
  }

  /**
   * Query logs
   * @param {Object} filters - Filter options
   * @param {number} limit - Maximum results
   * @returns {Array} Log entries
   */
  queryLogs(filters = {}, limit = 100) {
    let sql = "SELECT * FROM logs WHERE 1=1";
    const params = [];

    if (filters.level) {
      sql += " AND level = ?";
      params.push(filters.level);
    }

    if (filters.component) {
      sql += " AND component = ?";
      params.push(filters.component);
    }

    if (filters.since) {
      sql += " AND timestamp >= ?";
      params.push(filters.since);
    }

    sql += " ORDER BY timestamp DESC LIMIT ?";
    params.push(limit);

    return this.all(sql, params);
  }

  /**
   * Check if database is initialized
   * @private
   */
  checkInitialized() {
    if (!this.initialized || !this.db) {
      throw new Error(
        "SQLiteService not initialized. Call initialize() first.",
      );
    }
  }

  /**
   * Check if database is connected
   * @returns {boolean} True if connected
   */
  isConnected() {
    return this.initialized && this.db && this.db.open;
  }

  /**
   * Close database connection
   */
  close() {
    if (this.db) {
      try {
        this.db.close();
        this.initialized = false;
        logger.info("SQLite database closed", "SQLiteService");
      } catch (error) {
        logger.error("Failed to close database", "SQLiteService", error);
      }
    }
  }

  /**
   * Get database connection (for advanced usage)
   * @returns {Database} Better-sqlite3 database instance
   */
  getConnection() {
    this.checkInitialized();
    return this.db;
  }

  _requirePragma(name, value) {
    this.db.pragma(`${name} = ${value}`);
    const currentValue = this.db.pragma(name, { simple: true });

    if (String(currentValue) !== this._normalizePragmaValue(value)) {
      throw new Error(
        `SQLite pragma ${name} is ${currentValue}; expected ${value}.`,
      );
    }
  }

  _assertForeignKeysEnabled() {
    const foreignKeys = this.db.pragma("foreign_keys", { simple: true });
    if (foreignKeys !== 1) {
      throw new Error(
        "SQLite foreign key enforcement is disabled. Refusing to continue.",
      );
    }
  }

  _normalizePragmaValue(value) {
    const normalized = String(value).trim().toUpperCase();
    if (normalized === "ON" || normalized === "TRUE") {
      return "1";
    }
    if (normalized === "OFF" || normalized === "FALSE") {
      return "0";
    }
    return normalized;
  }
}

// Export singleton instance
export default new SQLiteService();
