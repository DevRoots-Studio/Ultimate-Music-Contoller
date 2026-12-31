import { fileURLToPath } from "node:url";

/** Brand colours. Everything visual in the product takes its accent from here. */
export const COLORS = Object.freeze({
  signal: "#FFCF33",
  ink: "#14161D",
  paper: "#F7F5EE",
});

/** The accent as Discord wants it: a number, not a "#rrggbb" string. */
export const ACCENT = Number.parseInt(COLORS.signal.slice(1), 16);

/** Four equaliser bars that together make a play triangle: many bots, one play button. */
const BARS = [
  { x: 10.5, height: 42 },
  { x: 22.75, height: 31 },
  { x: 35, height: 20 },
  { x: 47.25, height: 9 },
];
const BAR_WIDTH = 9;

/**
 * @param {string} color
 * @returns {string} the bars alone, on a 64 × 64 grid
 */
export function markShapes(color) {
  return BARS.map(
    ({ x, height }) =>
      `<rect x="${x}" y="${32 - height / 2}" width="${BAR_WIDTH}" height="${height}" rx="${BAR_WIDTH / 2}" fill="${color}"/>`,
  ).join("");
}

/**
 * The logo as SVG.
 * @param {{ size?: number, background?: string | null, color?: string, radius?: number }} [options]
 */
export function logoSvg({
  size = 64,
  background = COLORS.signal,
  color = COLORS.ink,
  radius = 15,
  scale = 1,
} = {}) {
  const tile = background
    ? `<rect width="64" height="64" rx="${radius}" fill="${background}"/>`
    : "";
  const shift = 32 - 32 * scale;
  const mark =
    scale === 1
      ? markShapes(color)
      : `<g transform="translate(${shift} ${shift}) scale(${scale})">${markShapes(color)}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64" role="img" aria-label="Ultimate Music Controller">${tile}${mark}</svg>`;
}

/** @param {string} name a file in this package's `assets` folder */
export const brandAsset = (name) => fileURLToPath(new URL(`../assets/${name}`, import.meta.url));
