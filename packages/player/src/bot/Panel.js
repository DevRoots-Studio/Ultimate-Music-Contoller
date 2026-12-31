import logger from "@umc/core/utils/logger.js";
import { finishedView, playerView } from "./views.js";

/** Discord allows five edits in five seconds per channel, and other bots need some of them. */
const MIN_EDIT_MS = 2_000;
const PROGRESS_MS = 15_000;

/** The one message that shows the player. It follows the music from song to song. */
export class Panel {
  /** @param {import("./MusicBot.js").MusicBot} bot */
  constructor(bot) {
    this.bot = bot;
    this.message = null;
    this.timer = null;
    this.editedAt = 0;
    this.pending = null;
    this.work = Promise.resolve();
  }

  view() {
    const { player, t, icon, profile } = this.bot;
    return playerView({ player, t, icon, image: profile?.controlPanelImageUrl });
  }

  /** Turns a message that was just sent into the player. */
  adopt(message) {
    if (!message) return;
    const old = this.message;
    this.message = message;
    if (old && old.id !== message.id) this._delete(old);
    this._watch();
  }

  /** A new song: the player stays where it is when it is the newest message, or moves down. */
  show() {
    return this._queue(async () => {
      const channel = this.bot.textChannel;
      if (!channel || !this.bot.player.isActive) return;
      const isLast = this.message && channel.lastMessageId === this.message.id;
      if (isLast) {
        await this._edit(this.view());
      } else {
        const old = this.message;
        this.message = await channel.send(this.view());
        if (old) this._delete(old);
      }
      this._watch();
    });
  }

  /** Brings the player up to date, together with other changes that follow at once. */
  refresh({ now = false } = {}) {
    if (!this.message || this.pending) return;
    const wait = now ? 250 : Math.max(500, this.editedAt + MIN_EDIT_MS - Date.now());
    this.pending = setTimeout(() => {
      this.pending = null;
      void this._queue(async () => {
        if (this.message && this.bot.player.isActive) await this._edit(this.view());
      });
    }, wait);
  }

  /** Replaces the player with a short note, so no dead buttons stay behind. */
  finish({ stoppedBy = null } = {}) {
    this._stopTimers();
    return this._queue(async () => {
      if (!this.message) return;
      const { t, icon } = this.bot;
      await this._edit(finishedView({ t, icon, stoppedBy }));
      this.message = null;
    });
  }

  destroy() {
    this._stopTimers();
    this.message = null;
  }

  async _edit(payload) {
    this.editedAt = Date.now();
    try {
      await this.message.edit(payload);
    } catch (error) {
      // Someone deleted it. The next song brings a new one.
      this.message = null;
      logger.debug(`Player message: ${error.message}`, `Bot ${this.bot.id}`);
    }
  }

  _delete(message) {
    message.delete().catch(() => {});
  }

  _watch() {
    clearInterval(this.timer);
    this.timer = setInterval(() => {
      if (this.bot.player.status === "playing") this.refresh();
    }, PROGRESS_MS);
    this.timer.unref();
  }

  _stopTimers() {
    clearInterval(this.timer);
    clearTimeout(this.pending);
    this.pending = null;
  }

  /** One after the other, so that an old edit never lands after a new one. */
  _queue(work) {
    this.work = this.work.then(work).catch((error) => {
      logger.debug(`Player message: ${error.message}`, `Bot ${this.bot.id}`);
    });
    return this.work;
  }
}
