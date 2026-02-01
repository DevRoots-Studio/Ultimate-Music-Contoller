/**
 * Database Service
 * Simple wrapper around st.db for managing JSON databases
 */

import { Database, JSONDriver } from "st.db";
import path from "path";
import { fileURLToPath } from "url";
import { dirname } from "path";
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
    if (this.initialized) return;

    try {
      const basePath = path.resolve(__dirname, "../../../database/data");

      // Create database connections
      const databases = [
        "config",
        "subscriptions",
        "subcontrollers",
        "codes",
        "tokens",
        "logs",
      ];

      for (const name of databases) {
        const filePath = path.join(basePath, `${name}.json`);
        const db = new Database({
          driver: new JSONDriver(filePath),
        });
        this.connections.set(name, db);
      }

      this.initialized = true;
      logger.success(
        "Database service initialized successfully",
        "DatabaseService",
      );
    } catch (error) {
      logger.error(
        "Failed to initialize database service",
        "DatabaseService",
        error,
      );
      throw error;
    }
  }

  /**
   * Get database connection
   */
  getConnection(name) {
    if (!this.initialized) {
      throw new Error("DatabaseService not initialized");
    }
    const db = this.connections.get(name);
    if (!db) {
      throw new Error(`Database ${name} not found`);
    }
    return db;
  }

  /**
   * Get value from database
   */
  async get(dbName, key) {
    try {
      const db = this.getConnection(dbName);
      return await db.get(key);
    } catch (error) {
      logger.error(
        `Failed to get key '${key}' from '${dbName}'`,
        "DatabaseService",
        error,
      );
      throw error;
    }
  }

  /**
   * Set value in database
   */
  async set(dbName, key, value) {
    try {
      const db = this.getConnection(dbName);
      await db.set(key, value);
    } catch (error) {
      logger.error(
        `Failed to set key '${key}' in '${dbName}'`,
        "DatabaseService",
        error,
      );
      throw error;
    }
  }

  /**
   * Check if key exists
   */
  async has(dbName, key) {
    try {
      const db = this.getConnection(dbName);
      return await db.has(key);
    } catch (error) {
      logger.error(
        `Failed to check key '${key}' in '${dbName}'`,
        "DatabaseService",
        error,
      );
      throw error;
    }
  }

  /**
   * Delete key from database
   */
  async delete(dbName, key) {
    try {
      const db = this.getConnection(dbName);
      await db.delete(key);
    } catch (error) {
      logger.error(
        `Failed to delete key '${key}' from '${dbName}'`,
        "DatabaseService",
        error,
      );
      throw error;
    }
  }

  /**
   * Push value to array
   */
  async push(dbName, key, value) {
    try {
      const db = this.getConnection(dbName);
      await db.push(key, value);
    } catch (error) {
      logger.error(
        `Failed to push to key '${key}' in '${dbName}'`,
        "DatabaseService",
        error,
      );
      throw error;
    }
  }

  /**
   * Get all data from database
   */
  async all(dbName) {
    try {
      const db = this.getConnection(dbName);
      return await db.all();
    } catch (error) {
      logger.error(
        `Failed to get all from '${dbName}'`,
        "DatabaseService",
        error,
      );
      throw error;
    }
  }

  /**
   * Clear database
   */
  async clear(dbName) {
    try {
      const db = this.getConnection(dbName);
      await db.clear();
    } catch (error) {
      logger.error(`Failed to clear '${dbName}'`, "DatabaseService", error);
      throw error;
    }
  }

  /**
   * Close all connections
   */
  async close() {
    this.connections.clear();
    this.initialized = false;
  }
}

export default new DatabaseService();
