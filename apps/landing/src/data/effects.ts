/** The values of packages/player/src/engine/filters.js, for the sound engine of this page. */
export const EFFECTS = [
  { id: "off", label: "No effect", about: "The song as it is." },
  { id: "bass", label: "More bass", about: "Lifts everything around 110 Hz." },
  { id: "treble", label: "More treble", about: "Lifts the high notes." },
  { id: "nightcore", label: "Nightcore", about: "Faster and higher by a quarter." },
  { id: "vaporwave", label: "Vaporwave", about: "Slower and deeper by a fifth." },
  { id: "surround", label: "Surround", about: "The music moves around you. Use headphones." },
  { id: "karaoke", label: "Karaoke", about: "Takes out what is in the middle, usually the voice." },
] as const;

export type EffectId = (typeof EFFECTS)[number]["id"];
