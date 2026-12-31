const SERVICE = "https://lrclib.net/api/search";
const TIMEOUT_MS = 8_000;
/** What video titles add to the name of a song. */
const EXTRAS =
  /\s*[([][^)\]]*(?:official|video|audio|lyrics?|remaster(?:ed)?|visuali[sz]er|hd|4k|mv|كلمات|حصري)[^)\]]*[)\]]/gi;

export function cleanTitle(title) {
  return title
    .replace(EXTRAS, "")
    .replace(/\s*\|.*$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** "[01:02.50] words" lines as seconds and words. */
export function parseSynced(text) {
  return (text ?? "").split("\n").flatMap((line) => {
    const match = /^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/.exec(line.trim());
    return match ? [{ at: Number(match[1]) * 60 + Number(match[2]), words: match[3] }] : [];
  });
}

/**
 * Looks words up in LRCLIB, a free collection. Only the title is sent.
 * @returns {Promise<{ title: string, artist: string, plain: string, synced: { at: number, words: string }[] } | null>}
 */
export async function findLyrics({ title, artist, duration }) {
  const clean = cleanTitle(title);
  // Titles of videos often hold both: "Artist - Song".
  const query = clean.includes(" - ") ? clean : `${artist} ${clean}`.trim();
  const response = await fetch(`${SERVICE}?${new URLSearchParams({ q: query })}`, {
    headers: { "User-Agent": "music-bot" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`The lyrics service answered ${response.status}`);
  const results = (await response.json()).filter((entry) => entry.plainLyrics);
  if (results.length === 0) return null;
  const distance = (entry) => (duration ? Math.abs(entry.duration - duration) : 0);
  const best = results.reduce((a, b) => (distance(b) < distance(a) ? b : a));
  return {
    title: best.trackName,
    artist: best.artistName,
    plain: best.plainLyrics,
    // The times only fit when it is the same recording.
    synced: distance(best) <= 3 ? parseSynced(best.syncedLyrics) : [],
  };
}
