/** Writes every size of the logo from the one drawing in index.js. Run after changing it. */
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { COLORS, logoSvg } from "./index.js";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const assets = fileURLToPath(new URL("../assets/", import.meta.url));

async function png(svg, size) {
  const canvas = createCanvas(size, size);
  canvas.getContext("2d").drawImage(await loadImage(Buffer.from(svg)), 0, 0, size, size);
  return canvas.encode("png");
}

/** An .ico that holds PNG images, which every current browser and Windows reads. */
function ico(images) {
  const header = Buffer.alloc(6 + images.length * 16);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, data }, index) => {
    const at = 6 + index * 16;
    header.writeUInt8(size >= 256 ? 0 : size, at);
    header.writeUInt8(size >= 256 ? 0 : size, at + 1);
    header.writeUInt16LE(1, at + 4);
    header.writeUInt16LE(32, at + 6);
    header.writeUInt32LE(data.length, at + 8);
    header.writeUInt32LE(offset, at + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...images.map((image) => image.data)]);
}

await mkdir(assets, { recursive: true });
const files = {
  "logo.svg": logoSvg(),
  "mark-ink.svg": logoSvg({ background: null }),
  "mark-paper.svg": logoSvg({ background: null, color: COLORS.paper }),
  "mark-emerald.svg": logoSvg({ background: null, color: COLORS.emerald }),
  "logo-512.png": await png(logoSvg({ size: 1024 }), 512),
  // Discord crops avatars to a circle and phones mask home-screen icons, so these fill the square.
  "avatar-1024.png": await png(logoSvg({ size: 1024, radius: 0, scale: 0.8 }), 1024),
  "apple-touch-icon.png": await png(logoSvg({ size: 1024, radius: 0, scale: 0.8 }), 180),
  "favicon.ico": ico(
    await Promise.all(
      [16, 32, 48].map(async (size) => ({ size, data: await png(logoSvg({ size: 512 }), size) })),
    ),
  ),
};
for (const [name, content] of Object.entries(files)) {
  await writeFile(path.join(assets, name), content);
}

for (const app of ["dashboard", "landing"]) {
  const target = path.join(root, "apps", app, "public");
  await mkdir(target, { recursive: true });
  await copyFile(path.join(assets, "logo.svg"), path.join(target, "favicon.svg"));
  await copyFile(path.join(assets, "favicon.ico"), path.join(target, "favicon.ico"));
  await copyFile(
    path.join(assets, "apple-touch-icon.png"),
    path.join(target, "apple-touch-icon.png"),
  );
}
console.log(`Wrote ${Object.keys(files).length} files.`);
