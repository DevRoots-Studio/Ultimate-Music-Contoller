const DAY = 86_400_000;

/** The database writes "2026-12-31 18:00:00" and means UTC. */
export function toDate(value: string): Date {
  return new Date(/^\d{4}-\d\d-\d\d \d\d:/.test(value) ? `${value.replace(" ", "T")}Z` : value);
}

const day = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const moment = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
const number = new Intl.NumberFormat("en");

export const formatDay = (value: string) => day.format(toDate(value));
export const formatMoment = (value: string) => moment.format(toDate(value));
export const formatNumber = (value: number) => number.format(value);

const STEPS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * DAY],
  ["month", 30 * DAY],
  ["day", DAY],
  ["hour", 3_600_000],
  ["minute", 60_000],
];

/** "3 hours ago", "in 2 days" */
export function formatAgo(value: string, now = Date.now()): string {
  const distance = toDate(value).getTime() - now;
  for (const [unit, size] of STEPS) {
    if (Math.abs(distance) >= size) return relative.format(Math.trunc(distance / size), unit);
  }
  return "just now";
}

/** What is left until a date, or null when it has passed. */
export function timeLeft(end: string, now = Date.now()): { days: number; text: string } | null {
  const left = toDate(end).getTime() - now;
  if (left <= 0) return null;
  const days = Math.floor(left / DAY);
  if (days >= 1) return { days, text: count(days, "day") };
  const hours = Math.floor(left / 3_600_000);
  return { days, text: hours >= 1 ? count(hours, "hour") : "less than an hour" };
}

export const count = (value: number, word: string, many = `${word}s`) =>
  `${formatNumber(value)} ${value === 1 ? word : many}`;

/** 254 → "4:14" */
export function formatClock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const [hours, minutes, rest] = [
    Math.floor(whole / 3_600),
    Math.floor((whole % 3_600) / 60),
    String(whole % 60).padStart(2, "0"),
  ];
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}

export function formatSize(bytes: number): string {
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(unit > 1 ? 1 : 0)} ${units[unit]}`;
}

/** "Chrome on Windows" from the long text that browsers send. */
export function browserName(agent: string | null): string {
  if (!agent) return "Unknown browser";
  const browser = /Edg\//.test(agent)
    ? "Edge"
    : /OPR\//.test(agent)
      ? "Opera"
      : /Firefox\//.test(agent)
        ? "Firefox"
        : /Chrome\//.test(agent)
          ? "Chrome"
          : /Safari\//.test(agent)
            ? "Safari"
            : "Browser";
  const system = /iPhone|iPad/.test(agent)
    ? "iOS"
    : /Android/.test(agent)
      ? "Android"
      : /Windows/.test(agent)
        ? "Windows"
        : /Mac OS/.test(agent)
          ? "macOS"
          : /Linux/.test(agent)
            ? "Linux"
            : null;
  return system ? `${browser} on ${system}` : browser;
}
