import { EventEmitter } from "node:events";
import logger from "@umc/core/utils/logger.js";
import { FILTERS } from "./filters.js";

export const MAX_QUEUE = 500;
const MAX_HISTORY = 50;
const MAX_ATTEMPTS = 3;
/** After this many songs in a row that don't play, something else is wrong. */
const MAX_FAILURES = 5;
/** A stream that ends this much too early broke off. */
const EARLY_END_SECONDS = 10;

export const LOOPS = ["off", "track", "queue"];

/**
 * The queue of one server. It decides what plays next and keeps going when a stream breaks.
 *
 * Events: `start` (track), `change`, `fail` (track, error), `finish` when nothing is left.
 */
export class GuildPlayer extends EventEmitter {
  /**
   * @param {{
   *   output: import("./audio.js").AudioOutput,
   *   stream: (track: object, options?: { fresh: boolean }) => Promise<{ url: string, headers?: object, live?: boolean }>,
   *   related?: (track: object, seen: Set<string>) => Promise<object | null>,
   *   volume?: number, autoplay?: boolean
   * }} options
   */
  constructor({ output, stream, related = async () => null, volume = 80, autoplay = false }) {
    super();
    this.output = output;
    this.stream = stream;
    this.related = related;
    this.current = null;
    this.upcoming = [];
    this.history = [];
    this.status = "idle";
    this.loop = "off";
    this.filter = "off";
    this.volume = volume;
    this.autoplay = autoplay;
    this.offset = 0;
    this.attempts = 0;
    this.failures = 0;
    this.isAnnounced = false;
    // Each new song or stop raises this. Work that started before it changed is thrown away.
    this.turn = 0;
    output.on("end", (result) => this._ended(result));
  }

  get isActive() {
    return this.current !== null;
  }

  get isPaused() {
    return this.status === "paused";
  }

  /** Where the song is, in seconds of the song. */
  get position() {
    if (!this.current || this.status === "loading") return this.offset;
    const position = this.offset + this.output.playedSeconds * FILTERS[this.filter].speed;
    return this.current.duration ? Math.min(position, this.current.duration) : position;
  }

  /** Seconds until the queue is done; live streams don't count. */
  get remaining() {
    const now = this.current ? Math.max(0, this.current.duration - this.position) : 0;
    return this.upcoming.reduce((sum, track) => sum + track.duration, now);
  }

  /** @returns {number} how many tracks fit in */
  add(tracks, { next = false } = {}) {
    const fitting = tracks.slice(0, Math.max(0, MAX_QUEUE - this.upcoming.length));
    if (next) this.upcoming.unshift(...fitting);
    else this.upcoming.push(...fitting);
    if (!this.current && this.status === "idle" && fitting.length > 0) {
      void this._advance();
    } else {
      this._prepareNext();
      this.emit("change");
    }
    return fitting.length;
  }

  /** @param {number} [count] 1 for the next song, more to jump further */
  skip(count = 1) {
    if (!this.current) return;
    const passed = this.upcoming.splice(0, count - 1);
    if (this.loop === "queue") this.upcoming.push(...passed);
    this._remember(this.current);
    if (this.loop === "queue") this.upcoming.push(this.current);
    void this._advance();
  }

  /** @returns {boolean} false when there is nothing to go back to */
  previous() {
    const track = this.history.pop();
    if (!track) return false;
    if (this.current) this.upcoming.unshift(this.current);
    if (this.loop === "queue") {
      const index = this.upcoming.lastIndexOf(track);
      if (index > 0) this.upcoming.splice(index, 1);
    }
    void this._play(track);
    return true;
  }

  pause() {
    if (this.status !== "playing") return false;
    this.output.pause();
    this._set("paused");
    return true;
  }

  resume() {
    if (this.status !== "paused") return false;
    this.output.resume();
    this._set("playing");
    return true;
  }

  /** @returns {number | null} the new position, or null when this song can't be moved in */
  seek(seconds) {
    if (!this.current || this.current.live || !this.current.duration) return null;
    const target = Math.min(Math.max(0, seconds), Math.max(0, this.current.duration - 1));
    void this._play(this.current, { from: target, isNew: false });
    return target;
  }

  setVolume(volume) {
    this.volume = Math.min(Math.max(0, Math.round(volume)), 150);
    this.output.setVolume(this.volume);
    this.emit("change");
    return this.volume;
  }

  /** Effects are part of the stream, so the song continues from the same place in a new one. */
  setFilter(filter) {
    if (!Object.hasOwn(FILTERS, filter)) return false;
    const { position } = this;
    this.filter = filter;
    if (this.current && !this.current.live)
      void this._play(this.current, { from: position, isNew: false });
    else this.emit("change");
    return true;
  }

  setLoop(loop) {
    this.loop = loop;
    this.emit("change");
  }

  setAutoplay(enabled) {
    this.autoplay = enabled;
    this.emit("change");
  }

  shuffle() {
    const list = this.upcoming;
    for (let index = list.length - 1; index > 0; index -= 1) {
      const other = Math.floor(Math.random() * (index + 1));
      [list[index], list[other]] = [list[other], list[index]];
    }
    this.emit("change");
  }

  /** @param {number} position counted from 1, as people see it @returns the removed track */
  remove(position) {
    const [track] = this.upcoming.splice(position - 1, 1);
    if (track) this.emit("change");
    return track ?? null;
  }

  move(from, to) {
    const track = this.upcoming[from - 1];
    if (!track) return null;
    this.upcoming.splice(from - 1, 1);
    this.upcoming.splice(to - 1, 0, track);
    this.emit("change");
    return track;
  }

  clear() {
    const count = this.upcoming.length;
    this.upcoming = [];
    this.emit("change");
    return count;
  }

  /** Ends everything without a `finish` event. */
  stop() {
    this.turn += 1;
    this.output.stop();
    if (this.current) this._remember(this.current);
    this.current = null;
    this.upcoming = [];
    this.offset = 0;
    this.loop = "off";
    this._set("idle");
  }

  /** What is needed to continue after a restart. */
  snapshot() {
    return {
      current: this.current,
      position: Math.floor(this.position),
      upcoming: this.upcoming,
      loop: this.loop,
      filter: this.filter,
    };
  }

  restore({ current, position = 0, upcoming = [], loop = "off", filter = "off" }) {
    this.upcoming = upcoming.slice(0, MAX_QUEUE);
    this.loop = LOOPS.includes(loop) ? loop : "off";
    this.filter = Object.hasOwn(FILTERS, filter) ? filter : "off";
    if (current) void this._play(current, { from: current.live ? 0 : position });
    else if (this.upcoming.length > 0) void this._advance();
  }

  destroy() {
    this.stop();
    this.output.destroy();
    this.removeAllListeners();
  }

  async _advance() {
    const track = this.upcoming.shift() ?? (await this._suggest());
    if (track === undefined) return;
    if (track) {
      await this._play(track);
      return;
    }
    this.turn += 1;
    this.output.stop();
    this.current = null;
    this.offset = 0;
    this._set("idle");
    this.emit("finish");
  }

  /** @returns a similar song, null without one, undefined when something else began meanwhile */
  async _suggest() {
    const last = this.current ?? this.history.at(-1);
    if (!this.autoplay || !last) return null;
    const { turn } = this;
    this.output.stop();
    this._set("loading");
    try {
      const track = await this.related(last, new Set(this.history.map((entry) => entry.url)));
      if (turn !== this.turn) return undefined;
      // Someone may have added a song while we were looking.
      return this.upcoming.shift() ?? (track ? { ...track, requestedBy: null } : null);
    } catch (error) {
      logger.warn(`Autoplay found nothing: ${error.message}`, "Player");
      return turn === this.turn ? null : undefined;
    }
  }

  async _play(track, { from = 0, isNew = true, retry = false } = {}) {
    const turn = ++this.turn;
    if (isNew) this.isAnnounced = false;
    this.output.stop();
    this.current = track;
    this.offset = from;
    if (!retry) this.attempts = 0;
    this._set("loading");
    try {
      const source = await this.stream(track, { fresh: retry });
      if (turn !== this.turn) return;
      this.output.start({ ...source, seek: from, filter: this.filter, volume: this.volume });
      this._set("playing");
      if (!this.isAnnounced) this.emit("start", track);
      this.isAnnounced = true;
      this._prepareNext();
    } catch (error) {
      if (turn === this.turn) this._failed(error);
    }
  }

  /** Asks for the next stream early, so there is no silence between songs. */
  _prepareNext() {
    const next = this.loop === "track" ? null : this.upcoming[0];
    if (next) this.stream(next).catch(() => {});
  }

  _ended({ error, played }) {
    const track = this.current;
    if (!track) return;
    const reached = this.offset + played * FILTERS[this.filter].speed;
    const early =
      track.live || (track.duration > 0 && reached < track.duration - EARLY_END_SECONDS);
    if (early || (error && played < 1)) {
      this.offset = reached;
      this._failed(error ?? new Error("The stream ended early"));
      return;
    }
    this.failures = 0;
    if (this.loop === "track") {
      void this._play(track);
      return;
    }
    this._remember(track);
    if (this.loop === "queue") this.upcoming.push(track);
    void this._advance();
  }

  /** Tries the same place again with a new address, then gives up on the song. */
  _failed(error) {
    const track = this.current;
    this.attempts += 1;
    if (this.attempts < MAX_ATTEMPTS && !error.permanent) {
      logger.debug(`Trying again (${this.attempts}): ${error.message}`, "Player");
      void this._play(track, {
        from: track.live ? 0 : this.offset,
        isNew: false,
        retry: true,
      });
      return;
    }
    logger.warn(`"${track.title}" doesn't play: ${error.message}`, "Player");
    this.failures += 1;
    this.emit("fail", track, error);
    if (this.failures >= MAX_FAILURES) {
      this.failures = 0;
      this.stop();
      this.emit("finish");
      return;
    }
    void this._advance();
  }

  _remember(track) {
    this.history.push(track);
    if (this.history.length > MAX_HISTORY) this.history.shift();
  }

  _set(status) {
    this.status = status;
    this.emit("change");
  }
}
