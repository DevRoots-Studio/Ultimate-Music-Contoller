import { fileURLToPath } from "node:url";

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

/** The hexagon of the DevRoots marks, on a 200 × 200 grid. */
const HEXAGON =
  "M87.88 25Q100 18 112.12 25L158.89 52Q171.01 59 171.01 73V127Q171.01 141 158.89 148L112.12 175Q100 182 87.88 175L41.11 148Q28.99 141 28.99 127V73Q28.99 59 41.11 52Z";
const BAR = 11;

/** A round-ended sound bar around the middle line. */
function bar(x, height) {
  const r = BAR / 2;
  const [top, bottom] = [100 - height / 2, 100 + height / 2];
  return `M${x - r} ${top}A${r} ${r} 0 0 1 ${x + r} ${top}V${bottom}A${r} ${r} 0 0 1 ${x - r} ${bottom}Z`;
}

/** The mark as one path; the bars are holes, so fill it with the "evenodd" rule. */
export const MARK_PATH =
  HEXAGON + [bar(56, 36), bar(78, 74), bar(100, 108), bar(122, 74), bar(144, 36)].join("");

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
