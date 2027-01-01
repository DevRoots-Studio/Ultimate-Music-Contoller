export type TrackId = "boats" | "grid" | "lantern";

export interface Example {
  id: TrackId;
  channel: string;
  bot: string;
  title: string;
  seconds: number;
  /** Where the song is when the page opens. */
  at: number;
  people: string[];
  /** The first one is also the colour of the channel, everywhere on the page. */
  colors: [ground: string, shape: string];
  /** The speed of its loop in sound.ts. */
  bpm: number;
}

/** An invented server. The songs only exist as the short loops that this page makes itself. */
export const EXAMPLES: Example[] = [
  {
    id: "boats",
    channel: "Lounge",
    bot: "Echo",
    title: "Paper Boats",
    seconds: 204,
    at: 74,
    people: ["Nora", "Sam", "Yusuf"],
    colors: ["#ffc53d", "#4a2500"],
    bpm: 78,
  },
  {
    id: "grid",
    channel: "Gaming",
    bot: "Juniper",
    title: "Grid Nine",
    seconds: 251,
    at: 168,
    people: ["Lina", "Tarek"],
    colors: ["#ff6b4a", "#4d0f05"],
    bpm: 122,
  },
  {
    id: "lantern",
    channel: "Study",
    bot: "Marlow",
    title: "Slow Lantern",
    seconds: 312,
    at: 31,
    people: ["Mira"],
    colors: ["#8ecbff", "#0c2c4f"],
    bpm: 64,
  },
];

/** The drawn cover of each example, as the inside of an SVG with a 400 × 400 grid. */
export const COVERS: Record<TrackId, string> = {
  boats: '<path d="M-60 500V353L130 90l110 160 60-70 160 144v176z"/>',
  grid: '<path d="M60 60h85v280H60zM175 130h85v210h-85zM290 200h55v140h-55z"/>',
  lantern: '<path d="M215 50a150 150 0 0 1 0 300zM185 350a150 150 0 0 1 0-300z"/>',
};

/** Heights of sound bars from 0.12 to 1. The same song always looks the same. */
export function waveform(id: string, bars: number): number[] {
  let seed = [...id].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 7);
  const random = () => {
    seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0;
    return seed / 2 ** 32;
  };
  const [slow, fast] = [2 + random() * 3, 7 + random() * 6];
  return Array.from({ length: bars }, (_, index) => {
    const at = index / (bars - 1);
    const edge = Math.min(1, at * 14, (1 - at) * 9);
    const verse = 0.62 + 0.3 * Math.sin(at * Math.PI * slow) + 0.12 * Math.sin(at * Math.PI * fast);
    return Number(Math.min(1, Math.max(0.12, edge * verse * (0.5 + 0.6 * random()))).toFixed(2));
  });
}

export const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
