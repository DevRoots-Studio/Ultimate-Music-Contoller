import type { Song } from "@umc/api/contract";

/** The loops that the website can play, by their names in its sound.ts. */
export type Loop = "boats" | "grid" | "lantern";
export type DemoSong = Song & { loop: Loop };

const SHAPES = [
  '<path d="M-60 500V353L130 90l110 160 60-70 160 144v176z"/>',
  '<path d="M60 60h85v280H60zM175 130h85v210h-85zM290 200h55v140h-55z"/>',
  '<path d="M215 50a150 150 0 0 1 0 300zM185 350a150 150 0 0 1 0-300z"/>',
  '<circle cx="200" cy="215" r="118"/>',
  '<path d="M40 120q80-70 160 0t160 0v45q-80 70-160 0t-160 0zm0 120q80-70 160 0t160 0v45q-80 70-160 0t-160 0z"/>',
  '<path d="M200 40 345 125v150L200 360 55 275V125z"/>',
  '<path d="M80 80h110v110H80zM210 210h110v110H210z"/>',
];

const cover = (shape: number, ground: string, ink: string) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><path fill="${ground}" d="M0 0h400v400H0z"/><g fill="${ink}">${SHAPES[shape]}</g></svg>`,
  )}`;

const FACES: Parameters<typeof cover>[] = [
  [0, "#4a2500", "#ffdc90"],
  [1, "#4d0f05", "#ffae9b"],
  [2, "#0c2c4f", "#bfe1ff"],
  [5, "#063a28", "#42f2a7"],
  [3, "#2b2540", "#c9b8ff"],
  [4, "#11343a", "#a5e6e3"],
  [6, "#3d2b1a", "#f3c98b"],
];

/** Pictures of the bots, drawn like the covers. */
export const face = (index: number) => cover(...FACES[index % FACES.length]!);

type Line = [
  title: string,
  artist: string,
  seconds: number,
  loop: Loop,
  ...Parameters<typeof cover>,
];

/** The first three are the songs of the website, in the colours of their channels. */
const LINES: Line[] = [
  ["Paper Boats", "Harbour Kids", 204, "boats", 0, "#ffc53d", "#4a2500"],
  ["Grid Nine", "Parallel Park", 251, "grid", 1, "#ff6b4a", "#4d0f05"],
  ["Slow Lantern", "Mill Pond", 312, "lantern", 2, "#8ecbff", "#0c2c4f"],
  ["Window Seat", "Harbour Kids", 187, "boats", 3, "#17324d", "#f2b84b"],
  ["Night Bus Home", "Parallel Park", 233, "grid", 4, "#2b2540", "#8fd3d1"],
  ["Warm Static", "Mill Pond", 276, "lantern", 5, "#4a1f2b", "#e98a6d"],
  ["Second Breakfast", "Harbour Kids", 168, "boats", 6, "#3d2b1a", "#f0b25a"],
  ["Checkpoint", "Parallel Park", 219, "grid", 1, "#11343a", "#f0ede4"],
  ["Rain on Level Two", "Mill Pond", 341, "lantern", 4, "#1f3b2d", "#e8e2c8"],
  ["Tiny Desk Lamp", "Harbour Kids", 195, "boats", 2, "#4b2f4f", "#f4c95d"],
];

/** Songs that don't exist, so nobody's work is shown as an example. */
export const CATALOG: DemoSong[] = LINES.map(([title, artist, duration, loop, ...picture]) => ({
  title,
  artist,
  url: `https://example.com/${title.toLowerCase().replaceAll(" ", "-")}`,
  thumbnail: cover(...picture),
  duration,
  live: false,
  loop,
}));

/** Finds a song, or pretends that there is one with these words. */
export function search(query: string): DemoSong {
  const words = query.trim().toLowerCase();
  const known = CATALOG.find(
    ({ title, url }) => url === words || title.toLowerCase().includes(words),
  );
  if (known) return known;
  const seed = [...words].reduce((sum, letter) => sum + letter.charCodeAt(0), 0);
  const model = CATALOG[seed % CATALOG.length]!;
  const isLink = /^https?:/.test(words);
  return { ...model, title: isLink ? "A song from your link" : query.trim(), url: model.url };
}
