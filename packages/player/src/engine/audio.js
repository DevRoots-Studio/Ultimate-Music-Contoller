import { spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import {
  AudioPlayerStatus,
  createAudioPlayer,
  createAudioResource,
  NoSubscriberBehavior,
  StreamType,
} from "@discordjs/voice";
import ffmpegStatic from "ffmpeg-static";
import RedactionService from "@umc/core/security/RedactionService.js";
import { FILTERS } from "./filters.js";

const FFMPEG = process.env.FFMPEG_PATH || ffmpegStatic || "ffmpeg";
/** Loudness is felt in decibels, so half the number should sound half as loud. */
const CURVE = 0.5 / Math.log10(2);
const START_TIMEOUT_MS = 25_000;

export function ffmpegArguments({ url, headers = {}, live = false, seek = 0, filter = "off" }) {
  const remote = /^https?:/.test(url);
  const chain = FILTERS[filter]?.chain;
  const headerText = Object.entries(headers)
    .filter(([name]) => name.toLowerCase() !== "cookie")
    .map(([name, value]) => `${name}: ${String(value).replace(/[\r\n]/g, " ")}\r\n`)
    .join("");
  return [
    ...["-hide_banner", "-nostdin", "-loglevel", "error"],
    ...(remote
      ? [
          // Songs come from strangers: a playlist file must not open anything on this computer.
          ...["-protocol_whitelist", "http,https,tls,tcp,crypto,httpproxy"],
          ...["-reconnect", "1", "-reconnect_streamed", "1", "-reconnect_delay_max", "5"],
          ...["-rw_timeout", "15000000"],
          ...(headerText ? ["-headers", headerText] : []),
        ]
      : []),
    ...(seek > 0 && !live ? ["-ss", seek.toFixed(2)] : []),
    ...["-i", url, "-map", "0:a:0", "-vn", "-sn", "-dn"],
    ...(chain ? ["-af", chain] : []),
    ...["-f", "s16le", "-ar", "48000", "-ac", "2", "pipe:1"],
  ];
}

/**
 * Turns a stream into sound for Discord. It plays one thing at a time.
 *
 * Events: `end` when the stream is over, with `{ error }` when it broke off.
 */
export class AudioOutput extends EventEmitter {
  /** @param {{ noSubscriber?: NoSubscriberBehavior }} [options] what happens while nobody is connected */
  constructor({ noSubscriber = NoSubscriberBehavior.Pause } = {}) {
    super();
    this.player = createAudioPlayer({ behaviors: { noSubscriber, maxMissedFrames: 250 } });
    this.current = null;
    this.player.on("error", (error) => this._finish(this.current, error));
    this.player.on("stateChange", (before, after) => {
      if (after.status === AudioPlayerStatus.Idle && before.status !== AudioPlayerStatus.Idle) {
        this._finish(this.current);
      }
    });
  }

  /** @param {{ url: string, headers?: object, live?: boolean, seek?: number, filter?: string, volume: number }} options */
  start({ volume, ...input }) {
    this.stop();
    const child = spawn(FFMPEG, ffmpegArguments(input), {
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    const run = { child, resource: null, stderr: "", timer: null, done: false };
    child.stderr.on("data", (chunk) => {
      run.stderr = (run.stderr + chunk).slice(-2_000);
    });
    child.on("error", (error) => this._finish(run, error));
    child.stdout.on("error", () => {});
    child.on("close", (code) => {
      run.exitCode = code;
    });
    run.timer = setTimeout(
      () => this._finish(run, new Error("The stream didn't start in time")),
      START_TIMEOUT_MS,
    );
    child.stdout.once("readable", () => clearTimeout(run.timer));

    run.resource = createAudioResource(child.stdout, {
      inputType: StreamType.Raw,
      inlineVolume: true,
    });
    run.resource.volume.setVolume((volume / 100) ** CURVE);
    this.current = run;
    this.player.play(run.resource);
  }

  /** Ends the current stream without an `end` event. */
  stop() {
    const run = this.current;
    this.current = null;
    if (run) this._clean(run);
    this.player.stop(true);
  }

  pause() {
    this.player.pause(true);
  }

  resume() {
    this.player.unpause();
  }

  setVolume(volume) {
    this.current?.resource.volume.setVolume((volume / 100) ** CURVE);
  }

  /** How long the current stream has played, in seconds. */
  get playedSeconds() {
    return (this.current?.resource.playbackDuration ?? 0) / 1_000;
  }

  destroy() {
    this.stop();
    this.removeAllListeners();
  }

  _finish(run, error = null) {
    if (!run || run.done || run !== this.current) return;
    run.done = true;
    const played = this.playedSeconds;
    const broken = error ?? (run.exitCode ? new Error(this._reason(run)) : null);
    this.current = null;
    this._clean(run);
    this.player.stop(true);
    this.emit("end", { error: broken, played });
  }

  _clean(run) {
    run.done = true;
    clearTimeout(run.timer);
    if (run.child.exitCode === null) run.child.kill("SIGKILL");
    run.child.stdout.destroy();
  }

  _reason(run) {
    const line = run.stderr.trim().split("\n").at(-1) || `ffmpeg stopped with ${run.exitCode}`;
    // The address of a stream holds a signature.
    return RedactionService.redactString(line.replace(/https?:\/\/\S+/g, "[address]"));
  }
}
