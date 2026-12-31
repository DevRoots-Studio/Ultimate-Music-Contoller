import { fileURLToPath } from "node:url";

/** The DevRoots palette. Everything visual in the product takes its colours from here. */
export const COLORS = Object.freeze({
  emerald: "#1AD688",
  mint: "#42F2A7",
  forest: "#0DA366",
  ink: "#0B1410",
  paper: "#F2F7F4",
});

/** The accent as Discord wants it: a number, not a "#rrggbb" string. */
export const ACCENT = Number.parseInt(COLORS.emerald.slice(1), 16);

/**
 * A play triangle cut into four equaliser bars: many bots, one play button.
 * On a 64 × 64 grid, the triangle goes from its flat side at LEFT to its tip at TIP.
 */
const LEFT = 11;
const TIP = 57;
const HALF_HEIGHT = 23;
const BAR = 9;
const GAP = 3.2;

const round = (value) => Number(value.toFixed(2));
const halfHeightAt = (x) => (HALF_HEIGHT * (TIP - x)) / (TIP - LEFT);

const MARK = [0, 1, 2, 3]
  .map((index) => {
    const from = LEFT + index * (BAR + GAP);
    const to = index === 3 ? TIP : from + BAR;
    const [a, b] = [halfHeightAt(from), halfHeightAt(to)];
    return `M${round(from)} ${round(32 - a)}L${round(to)} ${round(32 - b)}V${round(32 + b)}L${round(from)} ${round(32 + a)}Z`;
  })
  .join("");

/** The mark as one SVG path on a 64 × 64 grid. */
export const MARK_PATH = MARK;

/**
 * The logo as SVG. `scale` shrinks the mark inside its tile, for places that crop to a circle.
 * @param {{ size?: number, background?: string | null, color?: string, radius?: number, scale?: number }} [options]
 */
export function logoSvg({
  size = 64,
  background = COLORS.emerald,
  color = COLORS.ink,
  radius = 14,
  scale = 1,
} = {}) {
  const tile = background
    ? `<rect width="64" height="64" rx="${radius}" fill="${background}"/>`
    : "";
  const shift = round(32 - 32 * scale);
  const transform = scale === 1 ? "" : ` transform="translate(${shift} ${shift}) scale(${scale})"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64" role="img" aria-label="Ultimate Music Controller">${tile}<path d="${MARK}" fill="${color}"${transform}/></svg>`;
}

/** @param {string} name a file in this package's `assets` folder */
export const brandAsset = (name) => fileURLToPath(new URL(`../assets/${name}`, import.meta.url));
