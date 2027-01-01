/**
 * @typedef {object} Track
 * @property {string} url where people can open it
 * @property {string} title
 * @property {string} artist
 * @property {number} duration in seconds, 0 when unknown
 * @property {string | null} thumbnail
 * @property {boolean} live
 * @property {"youtube" | "spotify" | "web" | "file"} source
 * @property {string | null} [requestedBy] a user ID, or null when autoplay chose it
 */

/** @returns {Track} */
export const track = ({ url, title, artist, duration, thumbnail, live, source }) => ({
  url,
  title: String(title || "Unknown title").slice(0, 300),
  artist: String(artist || "").slice(0, 200),
  duration: live ? 0 : Math.max(0, Math.round(Number(duration) || 0)),
  thumbnail: /^https:/.test(thumbnail ?? "") ? thumbnail : null,
  live: Boolean(live),
  source,
});

/** "1:02:03" or "3:45" in seconds. */
export function parseClock(text) {
  const parts = String(text ?? "")
    .trim()
    .split(":");
  if (parts.length > 3 || parts.some((part) => !/^\d{1,5}$/.test(part))) return null;
  return parts.reduce((total, part) => total * 60 + Number(part), 0);
}

export function formatClock(seconds) {
  const total = Math.max(0, Math.floor(seconds || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = String(total % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}
