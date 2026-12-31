import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import path from "node:path";
import { invalid } from "@umc/core/utils/errors.js";
import { track } from "./track.js";

const MAX_REDIRECTS = 4;
const SOUND = /^(audio\/|video\/(mp4|webm|ogg)|application\/ogg)/i;
/** Lists of streams could point ffmpeg anywhere. */
const LIST = /mpegurl|x-scpls/i;

const internal = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 3],
]) {
  internal.addSubnet(address, prefix, "ipv4");
}
for (const [address, prefix] of [
  ["::", 128],
  ["::1", 128],
  ["64:ff9b::", 96],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
]) {
  internal.addSubnet(address, prefix, "ipv6");
}

export function isInternalAddress(address) {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1];
  if (mapped) return internal.check(mapped, "ipv4");
  return internal.check(address, isIP(address) === 6 ? "ipv6" : "ipv4");
}

/**
 * Refuses addresses inside the network of this computer. Anyone in a server can type a link, and
 * the bot must not become their way into the host.
 */
export async function assertPublicUrl(value, resolve = lookup) {
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol)) throw invalid("Only web links work.");
  if (url.username || url.password) throw invalid("Links with a password don't work.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host)
    ? [{ address: host }]
    : await resolve(host, { all: true }).catch(() => []);
  if (addresses.length === 0) throw invalid("That website doesn't exist.");
  if (addresses.some(({ address }) => isInternalAddress(address))) {
    throw invalid("That link isn't on the public internet.");
  }
  return url;
}

/** Follows a link to a sound file or a radio stream, checking every step. */
async function open(value) {
  let url = await assertPublicUrl(value);
  for (let step = 0; step <= MAX_REDIRECTS; step += 1) {
    const response = await fetch(url, {
      redirect: "manual",
      headers: { "Icy-MetaData": "0" },
      signal: AbortSignal.timeout(10_000),
    });
    await response.body?.cancel();
    const location = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && location) {
      url = await assertPublicUrl(new URL(location, url).href);
      continue;
    }
    return { url: url.href, response };
  }
  throw invalid("That link redirects too often.");
}

/** @returns {Promise<import("./track.js").Track | null>} null when the link isn't a sound */
export async function readDirect(value) {
  const { url, response } = await open(value);
  const type = response.headers.get("content-type") ?? "";
  if (!response.ok || !SOUND.test(type) || LIST.test(type)) return null;
  const name = decodeURIComponent(path.basename(new URL(url).pathname)) || new URL(url).hostname;
  return track({
    url: value,
    title: response.headers.get("icy-name") || name,
    artist: new URL(url).hostname,
    duration: 0,
    live: !response.headers.get("content-length"),
    source: "file",
  });
}

export const openDirect = async (value) => ({ url: (await open(value)).url });
