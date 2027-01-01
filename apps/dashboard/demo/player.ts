import type { PlayerCommand, PlayerState } from "@umc/api/contract";
import { type DemoSong, search } from "./catalog";
import type { Player } from "./world";

/** Seconds into the song. */
export const positionOf = ({ position, since, isPaused }: Player, now = Date.now()) =>
  isPaused ? position : position + (now - since) / 1000;

function put(player: Player, song: DemoSong | null, position = 0) {
  Object.assign(player, { current: song, position, since: Date.now(), isPaused: false });
}

/** Goes on to the next song. `isForced` when a person wants it, even if this song repeats. */
export function advance(player: Player, isForced = false) {
  const { current, loop, queue } = player;
  if (current && loop === "track" && !isForced) return put(player, current);
  if (current) {
    player.past.push(current);
    if (loop === "queue") queue.push(current);
  }
  put(player, queue.shift() ?? (player.autoplay && current ? search(current.artist) : null));
}

/** Does what the buttons and forms of the player ask for. */
export function control(player: Player, command: PlayerCommand) {
  const { action, value, to, query, channelId } = command;
  const { queue, current } = player;
  const at = Number(value) - 1;
  if (action === "toggle" && current) {
    const position = positionOf(player);
    Object.assign(player, { position, since: Date.now(), isPaused: !player.isPaused });
  } else if (action === "skip") advance(player, true);
  else if (action === "previous") {
    const before = player.past.pop();
    if (before && current) queue.unshift(current);
    if (before) put(player, before);
  } else if (action === "stop" || action === "leave") {
    queue.length = 0;
    put(player, null);
    if (action === "leave") player.channelId = null;
  } else if (action === "shuffle") {
    for (let index = queue.length - 1; index > 0; index -= 1) {
      const other = Math.floor(Math.random() * (index + 1));
      [queue[index], queue[other]] = [queue[other]!, queue[index]!];
    }
  } else if (action === "jump") {
    const [song] = queue.splice(at, 1);
    if (current) player.past.push(current);
    if (song) put(player, song);
  } else if (action === "move") queue.splice(Number(to) - 1, 0, ...queue.splice(at, 1));
  else if (action === "remove") queue.splice(at, 1);
  else if (action === "clear") queue.length = 0;
  else if (action === "seek") Object.assign(player, { position: Number(value), since: Date.now() });
  else if (action === "volume") player.volume = Number(value);
  else if (action === "loop") player.loop = value as Player["loop"];
  else if (action === "filter") player.filter = String(value);
  else if (action === "autoplay") player.autoplay = Boolean(value);
  else if (action === "play") {
    player.channelId = channelId ?? player.channelId;
    queue.push(search(query ?? ""));
    if (!current) advance(player);
  }
}

export function stateOf(
  player: Player,
  channels: PlayerState["channels"],
  listeners: number,
): PlayerState {
  const { current, queue, past, volume, loop, filter, autoplay, channelId } = player;
  return {
    status: current ? (player.isPaused ? "paused" : "playing") : "idle",
    current,
    position: current ? Math.min(positionOf(player), current.duration) : 0,
    upcoming: queue.slice(0, 50),
    upcomingTotal: queue.length,
    canGoBack: past.length > 0,
    ...{ volume, loop, filter, autoplay, channelId, listeners, channels },
  };
}
