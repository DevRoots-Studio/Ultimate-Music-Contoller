export interface Day {
  day: string;
  plays: number;
}

const DAY = 86_400_000;

/** The last days in order. The server leaves out days without music, the chart must not. */
export function lastDays(known: Day[], length = 14, now = Date.now()): Day[] {
  const plays = new Map(known.map((entry) => [entry.day, entry.plays]));
  return Array.from({ length }, (_, index) => {
    const day = new Date(now - (length - 1 - index) * DAY).toISOString().slice(0, 10);
    return { day, plays: plays.get(day) ?? 0 };
  });
}

/** A round number at or a little above the highest value, so the axis has clean labels. */
export function niceTop(highest: number): number {
  // Half of it is a label too, so it has to be even.
  if (highest <= 10) return highest <= 4 ? 4 : 10;
  const size = 10 ** Math.floor(Math.log10(highest));
  const step = [1, 2, 4, 5, 6, 8, 10].find((factor) => factor * size >= highest)!;
  return step * size;
}
