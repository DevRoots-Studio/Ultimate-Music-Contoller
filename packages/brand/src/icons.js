/**
 * Draws the emojis of the bots from Lucide icons (ISC licence) in the brand colour. The mark of the
 * player is ours. Run after adding a key to EmojiService.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { COLORS } from "./index.js";

const SIZE = 128;
/** Discord shows emojis at about 20 pixels, where Lucide's normal line is thin. */
const LINE = 2.6;

const ICONS = {
  add: "plus",
  admin: "shield-check",
  audit: "scroll-text",
  autoplay: "radio",
  back: "corner-up-left",
  backward: "rewind",
  bot: "bot",
  clock: "clock",
  dashboard: "layout-dashboard",
  disconnect: "log-out",
  edit: "pencil",
  filters: "sliders-vertical",
  forward: "fast-forward",
  freeze: "snowflake",
  heart: "heart",
  help: "circle-question-mark",
  history: "history",
  home: "house",
  info: "info",
  license: "ticket",
  link: "link",
  loop: "repeat",
  loop_one: "repeat-1",
  lyrics: "mic-vocal",
  move: "arrow-up-down",
  music: "music",
  next: "skip-forward",
  owner: "crown",
  pause: "pause",
  picture: "image",
  play: "play",
  previous: "skip-back",
  queue: "list-music",
  refresh: "refresh-cw",
  remove: "trash-2",
  search: "search",
  settings: "settings",
  shuffle: "shuffle",
  stats: "chart-column",
  stop: "square",
  subscription: "credit-card",
  success: "circle-check",
  token: "key-round",
  unfreeze: "sun",
  user: "user",
  volume_down: "volume-1",
  volume_up: "volume-2",
  warning: "triangle-alert",
};
/** Solid, as on every music player. */
const FILLED = new Set(["play", "pause", "stop", "next", "previous", "forward", "backward"]);
const TINTS = { warning: "#F5B83D", remove: "#F0524F", stop: "#F0524F", disconnect: "#F0524F" };

const source = path.join(
  path.dirname(createRequire(import.meta.url).resolve("lucide-static/package.json")),
  "icons",
);
const target = fileURLToPath(new URL("../../core/assets/emojis/", import.meta.url));

await mkdir(target, { recursive: true });
for (const [key, icon] of Object.entries(ICONS)) {
  const color = TINTS[key] ?? COLORS.emerald;
  const svg = (await readFile(path.join(source, `${icon}.svg`), "utf8"))
    .replace(/<!--.*?-->/s, "")
    .replace('width="24"', `width="${SIZE}"`)
    .replace('height="24"', `height="${SIZE}"`)
    .replace('stroke-width="2"', `stroke-width="${LINE}"`)
    .replace('fill="none"', `fill="${FILLED.has(key) ? color : "none"}"`)
    .replaceAll("currentColor", color);
  const canvas = createCanvas(SIZE, SIZE);
  canvas.getContext("2d").drawImage(await loadImage(Buffer.from(svg)), 0, 0, SIZE, SIZE);
  await writeFile(path.join(target, `${key}.png`), await canvas.encode("png"));
}
console.log(`Wrote ${Object.keys(ICONS).length} icons.`);
