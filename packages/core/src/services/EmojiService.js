import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import Config from "../config/config.js";
import SystemSettingsRepository from "../database/repositories/SystemSettingsRepository.js";
import { withTimeout } from "../utils/helpers.js";
import logger from "../utils/logger.js";

const REGISTRY = "emoji.set.";
const PREFIX = "umc_";
const MAX_SYNC_MS = 120_000;

/** What shows until an icon has been uploaded, or when Discord refuses it. */
export const FALLBACK = Object.freeze({
  add: "➕",
  admin: "🛡️",
  audit: "📜",
  autoplay: "📻",
  back: "↩️",
  backward: "⏪",
  bot: "🤖",
  clock: "⏱️",
  dashboard: "🎛️",
  disconnect: "👋",
  edit: "✏️",
  filters: "🎚️",
  forward: "⏩",
  freeze: "❄️",
  heart: "❤️",
  help: "❔",
  history: "🕘",
  home: "🏠",
  info: "ℹ️",
  license: "🎟️",
  link: "🔗",
  loop: "🔁",
  loop_one: "🔂",
  lyrics: "🎤",
  move: "↕️",
  music: "🎵",
  next: "⏭️",
  owner: "👑",
  pause: "⏸️",
  picture: "🖼️",
  play: "▶️",
  previous: "⏮️",
  queue: "📋",
  refresh: "🔄",
  remove: "🗑️",
  search: "🔎",
  settings: "⚙️",
  shuffle: "🔀",
  stats: "📊",
  stop: "⏹️",
  subscription: "💳",
  success: "✅",
  token: "🔑",
  unfreeze: "☀️",
  user: "👤",
  volume_down: "🔉",
  volume_up: "🔊",
  warning: "⚠️",
});

/**
 * Our icons as Discord emojis. An application's emojis only work in its own messages, so every bot
 * has its own copy, uploaded once and again when a picture changes.
 */
export class EmojiService {
  constructor(core) {
    this.core = core;
    this.store = new SystemSettingsRepository();
    this.sets = new Map();
    this.syncing = new Map();
    this.pictures = null;
  }

  /**
   * The icons of one application, as a function: `icon("play")`.
   * @param {string | null} applicationId
   * @returns {(key: keyof typeof FALLBACK) => string}
   */
  for(applicationId) {
    return (key) => {
      const emoji = applicationId ? this._set(applicationId)[key] : null;
      return emoji ? `<:${PREFIX}${key}:${emoji.id}>` : (FALLBACK[key] ?? "▫️");
    };
  }

  /** Uploads what is missing or changed. A failure leaves the fallbacks in place. */
  async sync(applicationId, token) {
    const running = this.syncing.get(applicationId);
    if (running) return running;
    const work = withTimeout(this._sync(applicationId, token), MAX_SYNC_MS)
      .catch((error) => logger.warn(`Icons of ${applicationId}: ${error.message}`, "Emojis"))
      .finally(() => this.syncing.delete(applicationId));
    this.syncing.set(applicationId, work);
    return work;
  }

  async _sync(applicationId, token) {
    const pictures = this._pictures();
    const set = this._set(applicationId);
    const complete = [...pictures].every(([key, { hash }]) => set[key]?.hash === hash);
    if (complete) return;

    const { discord } = this.core;
    const existing = new Map(
      (await discord.listApplicationEmojis(applicationId, token)).map((emoji) => [
        emoji.name,
        emoji.id,
      ]),
    );
    const next = {};
    for (const [key, { image, hash }] of pictures) {
      const id = existing.get(PREFIX + key);
      if (id && set[key]?.id === id && set[key].hash === hash) {
        next[key] = set[key];
        continue;
      }
      // Names must be unique, so the old picture goes first.
      if (id) await discord.deleteApplicationEmoji(applicationId, token, id);
      const created = await discord.createApplicationEmoji(applicationId, token, {
        name: PREFIX + key,
        image,
      });
      next[key] = { id: created.id, hash };
      // Saved one by one, so an interrupted upload continues where it stopped.
      this._save(applicationId, { ...set, ...next });
    }
    this._save(applicationId, next);
    logger.info(`Icons of ${applicationId} are up to date`, "Emojis");
  }

  _set(applicationId) {
    let set = this.sets.get(applicationId);
    if (!set) {
      set = this.store.getJson(REGISTRY + applicationId, {});
      this.sets.set(applicationId, set);
    }
    return set;
  }

  _save(applicationId, set) {
    this.sets.set(applicationId, set);
    this.store.setJson(REGISTRY + applicationId, set);
  }

  _pictures() {
    if (this.pictures) return this.pictures;
    this.pictures = new Map(
      Object.keys(FALLBACK).flatMap((key) => {
        const file = path.join(Config.EMOJIS.DIRECTORY, `${key}.png`);
        if (!fs.existsSync(file)) return [];
        const image = fs.readFileSync(file);
        const hash = createHash("sha256").update(image).digest("hex").slice(0, 16);
        return [[key, { image, hash }]];
      }),
    );
    return this.pictures;
  }
}
