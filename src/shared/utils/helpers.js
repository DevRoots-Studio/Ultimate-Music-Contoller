/**
 * Helper Utilities
 * Common helper functions used across the application
 */

import { DURATION_UNITS } from "./constants.js";
import moment from "moment";

/**
 * Parse duration string (e.g., "1mo", "5d") to moment-compatible format
 * @param {string} durationString - Duration in format: 1m, 1h, 1d, 1w, 1mo, 1y
 * @returns {Object} { value: number, unit: string }
 */
export function parseDuration(durationString) {
  const regex = /^(\d+)(mo|h|m|d|w|y)$/i;
  const match = durationString.match(regex);

  if (!match) {
    throw new Error("Invalid duration format. Use: 1h, 1m, 1d, 1w, 1mo, 1y");
  }

  const value = parseInt(match[1]);
  const unit = match[2].toLowerCase();

  if (!DURATION_UNITS[unit]) {
    throw new Error(`Invalid duration unit: ${unit}`);
  }

  return { value, unit: DURATION_UNITS[unit] };
}

/**
 * Calculate end date from duration
 * @param {string} durationString - Duration string
 * @param {Date} startDate - Start date (optional, defaults to now)
 * @returns {Date} End date
 */
export function calculateEndDate(durationString, startDate = new Date()) {
  const { value, unit } = parseDuration(durationString);
  return moment(startDate).add(value, unit).toDate();
}

/**
 * Convert duration string to total minutes (for analytics)
 * @param {string} durationString - Duration (e.g. "1mo", "7d")
 * @returns {number} Total minutes
 */
export function durationToMinutes(durationString) {
  const { value, unit } = parseDuration(durationString);
  return moment.duration(value, unit).asMinutes();
}

/**
 * Format duration to human-readable string
 * @param {string} durationString - Duration string
 * @returns {string} Formatted duration
 */
export function formatDuration(durationString) {
  const { value, unit } = parseDuration(durationString);
  const unitNames = {
    minutes: "minute",
    hours: "hour",
    days: "day",
    weeks: "week",
    months: "month",
    years: "year",
  };

  const unitName = unitNames[unit];
  return `${value} ${unitName}${value > 1 ? "s" : ""}`;
}

/**
 * Calculate time remaining until a date
 * @param {Date|string} endDate - End date
 * @returns {string} Human-readable time remaining
 */
export function formatTimeRemaining(endDate) {
  const now = moment();
  const end = moment(endDate);
  const diff = moment.duration(end.diff(now));

  if (diff.asSeconds() <= 0) {
    return "Expired";
  }

  if (diff.asDays() >= 1) {
    const days = Math.floor(diff.asDays());
    return `${days} day${days > 1 ? "s" : ""}`;
  } else if (diff.asHours() >= 1) {
    const hours = Math.floor(diff.asHours());
    return `${hours} hour${hours > 1 ? "s" : ""}`;
  } else {
    const minutes = Math.floor(diff.asMinutes());
    return `${minutes} minute${minutes > 1 ? "s" : ""}`;
  }
}

/**
 * Check if a date has expired
 * @param {Date|string} endDate - End date to check
 * @returns {boolean} True if expired
 */
export function isExpired(endDate) {
  return moment().isAfter(moment(endDate));
}

/**
 * Generate a unique ID
 * @param {string} prefix - Optional prefix
 * @returns {string} Unique ID
 */
export function generateId(prefix = "") {
  const timestamp = Date.now().toString(36);
  const randomStr = Math.random().toString(36).substring(2, 10);
  return prefix
    ? `${prefix}-${timestamp}${randomStr}`
    : `${timestamp}${randomStr}`;
}

/**
 * Sleep for a specified duration
 * @param {number} ms - Milliseconds to sleep
 * @returns {Promise<void>}
 */
export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Validate Discord ID format
 * @param {string} id - Discord ID to validate
 * @returns {boolean} True if valid
 */
export function isValidDiscordId(id) {
  return /^\d{17,19}$/.test(id);
}

/**
 * Truncate string to max length
 * @param {string} str - String to truncate
 * @param {number} maxLength - Maximum length
 * @param {string} suffix - Suffix to add if truncated (default: '...')
 * @returns {string} Truncated string
 */
export function truncate(str, maxLength, suffix = "...") {
  if (str.length <= maxLength) return str;
  return str.substring(0, maxLength - suffix.length) + suffix;
}

/**
 * Deep clone an object
 * @param {Object} obj - Object to clone
 * @returns {Object} Cloned object
 */
export function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

/**
 * Retry a function with exponential backoff
 * @param {Function} fn - Async function to retry
 * @param {number} maxRetries - Maximum number of retries
 * @param {number} baseDelay - Base delay in ms (doubles each retry)
 * @returns {Promise<any>} Result of the function
 */
export async function retryWithBackoff(fn, maxRetries = 3, baseDelay = 1000) {
  let lastError;

  for (let i = 0; i < maxRetries; i++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (i < maxRetries - 1) {
        const delay = baseDelay * Math.pow(2, i);
        await sleep(delay);
      }
    }
  }

  throw lastError;
}

/**
 * Format bytes to human-readable size
 * @param {number} bytes - Bytes to format
 * @returns {string} Formatted size
 */
export function formatBytes(bytes) {
  if (bytes === 0) return "0 Bytes";

  const k = 1024;
  const sizes = ["Bytes", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));

  return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + " " + sizes[i];
}

/**
 * Create a debounced function
 * @param {Function} fn - Function to debounce
 * @param {number} delay - Delay in ms
 * @returns {Function} Debounced function
 */
export function debounce(fn, delay) {
  let timeoutId;

  return function (...args) {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => fn.apply(this, args), delay);
  };
}

export default {
  parseDuration,
  calculateEndDate,
  formatDuration,
  formatTimeRemaining,
  isExpired,
  generateId,
  sleep,
  isValidDiscordId,
  truncate,
  deepClone,
  retryWithBackoff,
  formatBytes,
  debounce,
};
