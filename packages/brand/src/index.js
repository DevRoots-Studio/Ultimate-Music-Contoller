import { fileURLToPath } from "node:url";
import { MARK_PATH } from "./mark.js";

export { MARK_PATH };

/** The DevRoots palette. Everything visual in the product takes its colours from here. */
export const COLORS = Object.freeze({
  mint: "#42F2A7",
  emerald: "#1AD688",
  forest: "#0DA366",
  ink: "#040907",
  surface: "#0B1410",
  paper: "#F2F7F4",
});

/** The accent as Discord wants it: a number, not a "#rrggbb" string. */
export const ACCENT = Number.parseInt(COLORS.emerald.slice(1), 16);

const TWO_TONE = `<linearGradient id="umc" x2="1" y2="0"><stop offset=".5" stop-color="${COLORS.mint}"/><stop offset=".5" stop-color="${COLORS.forest}"/></linearGradient>`;

/**
 * The logo as SVG.
 * @param {{
 *   size?: number,
 *   color?: string | null,
 *   background?: string | null,
 *   radius?: number,
 *   scale?: number,
 * }} [options] `color` replaces the two greens with one colour. `background` puts the mark on a tile,
 *   with `radius` for its corners and `scale` for the size of the mark on it.
 */
export function logoSvg({
  size = 200,
  color = null,
  background = null,
  radius = 44,
  scale = background ? 0.86 : 1,
} = {}) {
  const shift = Number((100 - 100 * scale).toFixed(2));
  // The mark leaves a margin in its grid. Without a tile it fills the whole picture.
  const viewBox = background ? "0 0 200 200" : "16 16 168 168";
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${viewBox}" role="img" aria-label="Ultimate Music Controller">`,
    color ? "" : `<defs>${TWO_TONE}</defs>`,
    background ? `<rect width="200" height="200" rx="${radius}" fill="${background}"/>` : "",
    `<path fill-rule="evenodd" d="${MARK_PATH}" fill="${color ?? "url(#umc)"}"`,
    scale === 1 ? "" : ` transform="translate(${shift} ${shift}) scale(${scale})"`,
    "/></svg>",
  ].join("");
}

/** @param {string} name a file in this package's `assets` folder */
export const brandAsset = (name) => fileURLToPath(new URL(`../assets/${name}`, import.meta.url));
