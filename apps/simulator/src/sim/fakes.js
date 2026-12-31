/** Stand-ins for what the bots need besides Discord's gateway: its API, songs and sound. */
import { EventEmitter } from "node:events";
import { conflict, notFound } from "@umc/core/utils/errors.js";
import { nextId } from "./SimDiscord.js";

export const botIdOf = (number) => String(900_000_000_000_000_000n + BigInt(number));
export const CONTROLLER_ID = "800000000000000000";
export const secretOf = (id) => `${"T".repeat(12)}${id}.${"a".repeat(6)}.${"b".repeat(30)}`;

export class SimApi {
  constructor(discord) {
    this.discord = discord;
    this.refused = new Set();
    this.closedMessages = new Set();
    this.isDown = false;
  }

  async identify(secret) {
    if (this.isDown) throw conflict("Discord can't be reached to check the token.");
    const id = /(\d{17,20})\./.exec(secret)?.[1];
    if (!id || this.refused.has(id)) return null;
    return {
      ...(await this.user(id)),
      id,
      applicationId: id,
      intents: { messageContent: true, members: false, presence: false },
    };
  }

  async user(id) {
    const person = this.discord.people.get(id);
    return { id, name: person?.name ?? `Bot ${id.slice(-2)}`, avatarUrl: null };
  }

  async sendToUser(userId, payload) {
    if (this.closedMessages.has(userId)) return { sent: false, reason: "Closed" };
    const { checkMessage } = await import("./payloadRules.js");
    this.discord.check(checkMessage(payload), "Direct message");
    this.discord.directMessages.push({ id: nextId(), userId, payload: structuredClone(payload) });
    this.discord.emit("change");
    return { sent: true };
  }

  async sendToChannel(channelId, payload) {
    const channel = this.discord.channels.get(channelId);
    if (!channel) return { sent: false, reason: "Unknown Channel" };
    const { checkMessage } = await import("./payloadRules.js");
    this.discord.check(checkMessage(payload), "Log message");
    channel.messages.push({ id: nextId(), channelId, payload: structuredClone(payload) });
    this.discord.emit("change");
    return { sent: true };
  }

  async listApplicationEmojis() {
    return [];
  }

  async createApplicationEmoji() {
    return { id: nextId() };
  }

  async deleteApplicationEmoji() {}
}

const TITLES = [
  ["Fairuz", "Nassam Alayna El Hawa", 297],
  ["Umm Kulthum", "Enta Omri", 3540],
  ["Queen", "Bohemian Rhapsody", 354],
  ["Daft Punk", "Around the World", 429],
  ["Hans Zimmer", "Time", 275],
  ["Miles Davis", "So What", 562],
  ["Nina Simone", "Feeling Good", 174],
  ["Abdul Basit", "Surah Ar-Rahman", 1260],
];

const song = ([artist, title, duration], index = 0) => ({
  url: `https://www.youtube.com/watch?v=sim${String(index).padStart(8, "0")}`,
  title,
  artist,
  duration,
  thumbnail: null,
  live: false,
  source: "youtube",
});

/** Answers every search. "broken" doesn't play, "nothing" isn't found, "slow" takes a while. */
export class SimSources {
  constructor() {
    this.catalog = TITLES.map(song);
    this.extra = 100;
  }

  async resolve(query) {
    if (/nothing/i.test(query)) throw notFound("Nothing was found. Try other words.");
    if (/slow/i.test(query)) await new Promise((resolve) => setTimeout(resolve, 3_500));
    const amount = Number(/list[= ](\d+)/i.exec(query)?.[1] ?? 0);
    if (amount) {
      const tracks = Array.from({ length: amount }, (_, index) =>
        song(["Various", `Song ${index + 1}`, 180 + index], (this.extra += 1)),
      );
      return { name: "Test list", tracks };
    }
    const known = this.catalog.find((track) =>
      `${track.artist} ${track.title}`.toLowerCase().includes(query.toLowerCase()),
    );
    const track = known ?? song(["Someone", query, 200], (this.extra += 1));
    return { name: null, tracks: [{ ...track }] };
  }

  async search(query) {
    if (/nothing/i.test(query)) return [];
    return this.catalog.map((track) => ({ ...track }));
  }

  async suggest(text) {
    return [`${text} live`, `${text} remix`];
  }

  async stream(track) {
    if (/broken/i.test(track.title)) {
      throw Object.assign(new Error("Video unavailable"), { permanent: true });
    }
    return { url: `sim:${track.url}` };
  }

  async related(track, seen) {
    return this.catalog.find((entry) => !seen.has(entry.url) && entry.url !== track.url) ?? null;
  }
}

/** Sound without sound: a clock that a test can move. */
export class SimOutput extends EventEmitter {
  constructor({ speed = 1 } = {}) {
    super();
    this.speed = speed;
    this.current = null;
    this.startedAt = null;
    this.played = 0;
    this.timer = null;
  }

  start(options) {
    this.stop();
    this.current = options;
    this.startedAt = Date.now();
    if (this.length) this._schedule();
  }

  stop() {
    clearTimeout(this.timer);
    this.current = null;
    this.startedAt = null;
    this.played = 0;
  }

  pause() {
    this.played = this.playedSeconds;
    this.startedAt = null;
    clearTimeout(this.timer);
  }

  resume() {
    this.startedAt = Date.now();
    if (this.length) this._schedule();
  }

  setVolume(volume) {
    this.volume = volume;
  }

  get playedSeconds() {
    const running = this.startedAt ? ((Date.now() - this.startedAt) / 1000) * this.speed : 0;
    return this.played + running;
  }

  /** Lets time pass in the song. */
  advance(seconds) {
    this.played += seconds;
  }

  /** The stream is over, or breaks with an error. */
  end(error = null) {
    const played = this.playedSeconds;
    this.stop();
    this.emit("end", { played, error });
  }

  destroy() {
    this.stop();
    this.removeAllListeners();
  }

  _schedule() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.end(), ((this.length - this.played) / this.speed) * 1000);
  }
}

/** Joins the simulated voice channel at once. */
export class SimVoice {
  constructor({ bot, output, discord }) {
    this.bot = bot;
    this.output = output;
    this.discord = discord;
    this.failures = 0;
  }

  async join(channel) {
    if (this.failures > 0) {
      this.failures -= 1;
      throw new Error("The voice connection didn't get ready");
    }
    this.discord.moveTo(this.bot.id, channel.id);
  }

  leave() {
    this.discord.moveTo(this.bot.id, null);
  }
}
