import { notFound, unavailable } from "@umc/core/utils/errors.js";
import { track } from "./track.js";

const LINK =
  /^https:\/\/open\.spotify\.com\/(?:intl-[\w-]+\/)?(track|album|playlist)\/([A-Za-z0-9]{22})/;

export const isSpotifyUrl = (value) => LINK.test(value);

/**
 * Reads titles from Spotify's public player for websites. Spotify doesn't give out its sound, so
 * each song is looked up on YouTube when it is its turn.
 */
export async function readSpotify(value) {
  const [, kind, id] = LINK.exec(value);
  let page;
  try {
    const response = await fetch(`https://open.spotify.com/embed/${kind}/${id}`, {
      signal: AbortSignal.timeout(12_000),
    });
    if (response.status === 404) throw notFound("Spotify doesn't know that link.");
    page = await response.text();
  } catch (error) {
    if (error.code === "NOT_FOUND") throw error;
    throw unavailable("Spotify can't be reached right now.", error);
  }
  return parseSpotify(page, value);
}

/** @returns {{ name: string, tracks: import("./track.js").Track[] }} */
export function parseSpotify(page, link) {
  const json = /<script id="__NEXT_DATA__"[^>]*>(.+?)<\/script>/s.exec(page)?.[1];
  const entity = json && JSON.parse(json).props?.pageProps?.state?.data?.entity;
  if (!entity) throw unavailable("Spotify shows that link in a way that can't be read.");
  const cover =
    entity.coverArt?.sources?.at(-1)?.url ?? entity.visualIdentity?.image?.at(-1)?.url ?? null;
  const list = entity.trackList?.length
    ? entity.trackList.map((item) => ({
        id: item.uri?.split(":").at(-1),
        title: item.title,
        artist: item.subtitle?.replaceAll("\u00a0", " "),
        milliseconds: item.duration,
      }))
    : [
        {
          id: entity.id,
          title: entity.name ?? entity.title,
          artist: entity.artists?.map((artist) => artist.name).join(", "),
          milliseconds: entity.duration,
        },
      ];
  return {
    name: entity.name ?? entity.title,
    tracks: list
      .filter((item) => item.title)
      .map((item) =>
        track({
          url: item.id ? `https://open.spotify.com/track/${item.id}` : link,
          title: item.title,
          artist: item.artist,
          duration: item.milliseconds / 1000,
          thumbnail: cover,
          live: false,
          source: "spotify",
        }),
      ),
  };
}
