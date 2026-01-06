/**
 * Database Service
 * Abstraction layer for database operations
 * Currently uses st.db (JSON), can be easily migrated to MongoDB/PostgreSQL
 */

import { Database, JSONDriver } from "st.db";
import path from "path";
import { fileURLToPath } from "url";
import { dirname } from "path";
import Config from "../../config/config.js";
import logger from "../utils/logger.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

class DatabaseService {
  constructor() {
    this.connections = new Map();
    this.initialized = false;
  }

  /**
   * Initialize all database connections
   */
  async initialize() {
    if (this.initialized) {
      logger.warn("Database already initialized", "DatabaseService");
      return;
    }

    try {
      const basePath = path.resolve(__dirname, "../../../database/data");

      // Main Controller databases
      this.connections.set(
        "config",
        this._createConnection(basePath, "config.json")
      );
      this.connections.set(
        "subscriptions",
        this._createConnection(basePath, "subscriptions.json")
      );
      this.connections.set(
        "subcontrollers",
        this._createConnection(basePath, "subcontrollers.json")
      );
      this.connections.set(
        "codes",
        this._createConnection(basePath, "codes.json")
      );
      this.connections.set(
        "tokens",
        this._createConnection(basePath, "tokens.json")
      );
      this.connections.set(
        "logs",
        this._createConnection(basePath, "logs.json")
      );

      this.initialized = true;
      logger.success(
        "Database service initialized successfully",
        "DatabaseService"
      );
    } catch (error) {
      logger.error(
        "Failed to initialize database service",
        "DatabaseService",
        error
      );
      throw error;
    }
  }

  /**
   * Create a database connection
   * @private
   */
  _createConnection(basePath, filename) {
    const filePath = path.join(basePath, filename);
    return new Database({
      driver: new JSONDriver(filePath),
    });
  }

  /**
   * Get a database connection
   * @param {string} name - Database name
   * @returns {Database} Database instance
   */
  getConnection(name) {
    if (!this.initialized) {
      throw new Error(
        "Database service not initialized. Call initialize() first."
      );
    }

    const connection = this.connections.get(name);
    if (!connection) {
      throw new Error(`Database connection '${name}' not found`);
    }

    return connection;
  }

  /**
   * Get value from database
   * @param {string} dbName - Database name
   * @param {string} key - Key to retrieve
   * @returns {Promise<any>} Value
   */
  async get(dbName, key) {
    try {
      const db = this.getConnection(dbName);
      return await db.get(key);
    } catch (error) {
      logger.error(
        `Failed to get key '${key}' from '${dbName}'`,
        "DatabaseService",
        error
      );
      throw error;
    }
  }

  /**
   * Set value in database
   * @param {string} dbName - Database name
   * @param {string} key - Key to set
   * @param {any} value - Value to set
   * @returns {Promise<void>}
   */
  async set(dbName, key, value) {
    try {
      const db = this.getConnection(dbName);
      await db.set(key, value);
    } catch (error) {
      logger.error(
        `Failed to set key '${key}' in '${dbName}'`,
        "DatabaseService",
        error
      );
      throw error;
    }
  }

  /**
   * Push value to array in database
   * @param {string} dbName - Database name
   * @param {string} key - Key of the array
   * @param {any} value - Value to push
   * @returns {Promise<void>}
   */
  async push(dbName, key, value) {
    try {
      const db = this.getConnection(dbName);
      await db.push(key, value);
    } catch (error) {
      logger.error(
        `Failed to push to key '${key}' in '${dbName}'`,
        "DatabaseService",
        error
      );
      throw error;
    }
  }

  /**
   * Delete key from database
   * @param {string} dbName - Database name
   * @param {string} key - Key to delete
   * @returns {Promise<void>}
   */
  async delete(dbName, key) {
    try {
      const db = this.getConnection(dbName);
      await db.delete(key);
    } catch (error) {
      logger.error(
        `Failed to delete key '${key}' from '${dbName}'`,
        "DatabaseService",
        error
      );
      throw error;
    }
  }

  /**
   * Check if key exists
   * @param {string} dbName - Database name
   * @param {string} key - Key to check
   * @returns {Promise<boolean>} True if exists
   */
  async has(dbName, key) {
    try {
      const db = this.getConnection(dbName);
      return await db.has(key);
    } catch (error) {
      logger.error(
        `Failed to check key '${key}' in '${dbName}'`,
        "DatabaseService",
        error
      );
      throw error;
    }
  }

  /**
   * Get all data from a database
   * @param {string} dbName - Database name
   * @returns {Promise<Object>} All data
   */
  async all(dbName) {
    try {
      const db = this.getConnection(dbName);
      return await db.all();
    } catch (error) {
      logger.error(
        `Failed to get all data from '${dbName}'`,
        "DatabaseService",
        error
      );
      throw error;
    }
  }

  /**
   * Clear all data from a database
   * @param {string} dbName - Database name
   * @returns {Promise<void>}
   */
  async clear(dbName) {
    try {
      const db = this.getConnection(dbName);
      await db.clear();
      logger.info(`Cleared all data from '${dbName}'`, "DatabaseService");
    } catch (error) {
      logger.error(`Failed to clear '${dbName}'`, "DatabaseService", error);
      throw error;
    }
  }

  /**
   * Close all database connections
   */
  async close() {
    try {
      // st.db doesn't require explicit closing, but keeping method for future compatibility
      this.connections.clear();
      this.initialized = false;
      logger.info("Database connections closed", "DatabaseService");
    } catch (error) {
      logger.error(
        "Failed to close database connections",
        "DatabaseService",
        error
      );
      throw error;
    }
  }
}

// Export singleton instance
export default new DatabaseService();
