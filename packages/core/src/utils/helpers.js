import { randomBytes } from "node:crypto";
import { DURATION_UNITS } from "./constants.js";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const UNIT_MS = { minutes: MINUTE, hours: HOUR, days: DAY, weeks: 7 * DAY };
/** Averages, for statistics only. End dates use the calendar. */
const AVERAGE_MONTH_MS = 30.436875 * DAY;

/** Reads "30m", "12h", "7d", "2w", "1mo" or "1y". */
export function parseDuration(text) {
  const match = /^(\d{1,5})(mo|m|h|d|w|y)$/i.exec(String(text ?? "").trim());
  const value = match ? Number(match[1]) : 0;
  if (!match || value < 1) {
    throw new Error("Invalid duration. Examples: 12h, 7d, 2w, 1mo, 1y");
  }
  return { value, unit: DURATION_UNITS[match[2].toLowerCase()] };
}

/** Adds calendar months, so 31 January + 1 month is the last day of February. */
function addMonths(date, months) {
  const result = new Date(date);
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const lastDay = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
  ).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
}

/** Moves a date by a duration; `direction` -1 goes back in time. */
export function shiftDate(date, duration, direction = 1) {
  const { value, unit } = parseDuration(duration);
  const start = new Date(date);
  if (Number.isNaN(start.getTime())) throw new Error("Invalid date");
  let result;
  if (unit === "months") result = addMonths(start, direction * value);
  else if (unit === "years") result = addMonths(start, direction * value * 12);
  else result = new Date(start.getTime() + direction * value * UNIT_MS[unit]);
  if (result.getUTCFullYear() > 9999) throw new Error("That duration is too long");
  return result;
}

export function calculateEndDate(duration, startDate = new Date()) {
  return shiftDate(startDate, duration);
}

export function durationToMinutes(duration) {
  const { value, unit } = parseDuration(duration);
  const months = unit === "months" ? value : unit === "years" ? value * 12 : 0;
  return (months ? months * AVERAGE_MONTH_MS : value * UNIT_MS[unit]) / MINUTE;
}

const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** "1mo" as "1 month". */
export function formatDuration(duration) {
  const { value, unit } = parseDuration(duration);
  return plural(value, unit.slice(0, -1));
}

export function formatTimeRemaining(endDate) {
  const left = new Date(endDate).getTime() - Date.now();
  if (!(left > 0)) return "Expired";
  if (left >= DAY) return plural(Math.floor(left / DAY), "day");
  if (left >= HOUR) return plural(Math.floor(left / HOUR), "hour");
  return plural(Math.max(1, Math.floor(left / MINUTE)), "minute");
}

export function isExpired(endDate) {
  return new Date(endDate).getTime() <= Date.now();
}

export function generateId(prefix = "") {
  const id = `${Date.now().toString(36)}${randomBytes(5).toString("hex")}`;
  return prefix ? `${prefix}-${id}` : id;
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function isValidDiscordId(id) {
  return /^\d{17,20}$/.test(String(id ?? ""));
}

export function truncate(text, maxLength, suffix = "…") {
  const value = String(text ?? "");
  return value.length <= maxLength ? value : value.slice(0, maxLength - suffix.length) + suffix;
}

export function formatBytes(bytes) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${Math.round((bytes / 1024 ** index) * 100) / 100} ${units[index]}`;
}

/** Rejects when `promise` takes longer than `ms`. The work itself isn't stopped. */
export function withTimeout(promise, ms, message = "Took too long") {
  let timer;
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

/** Runs `work` for every item, at most `limit` at once. Results have the shape of allSettled. */
export async function mapLimit(items, limit, work) {
  const list = [...items];
  const results = new Array(list.length);
  let next = 0;
  const worker = async () => {
    while (next < list.length) {
      const index = next++;
      try {
        results[index] = { status: "fulfilled", value: await work(list[index], index) };
      } catch (reason) {
        results[index] = { status: "rejected", reason };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, list.length) }, worker));
  return results;
}
