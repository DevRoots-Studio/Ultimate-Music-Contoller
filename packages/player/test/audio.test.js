/** Real sound through ffmpeg and the voice library, without a server at the end. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { NoSubscriberBehavior } from "@discordjs/voice";
import ffmpeg from "ffmpeg-static";
import { AudioOutput, ffmpegArguments } from "../src/engine/audio.js";
import { FILTERS } from "../src/engine/filters.js";

const directory = fs.mkdtempSync(path.join(os.tmpdir(), "umc-audio-"));
const tone = path.join(directory, "tone.mp3");
before(() =>
  execFileSync(ffmpeg, ["-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=3", tone]),
);
after(() => fs.rmSync(directory, { recursive: true, force: true }));

const decode = (options) =>
  execFileSync(ffmpeg, ffmpegArguments({ url: tone, ...options }), { maxBuffer: 1 << 26 });
const seconds = (pcm) => pcm.length / (48_000 * 2 * 2);

test("seeking skips the start and every effect works in this ffmpeg", () => {
  assert.ok(Math.abs(seconds(decode({})) - 3) < 0.1);
  assert.ok(Math.abs(seconds(decode({ seek: 2 })) - 1) < 0.1);
  for (const [name, { speed }] of Object.entries(FILTERS)) {
    const length = seconds(decode({ filter: name }));
    assert.ok(Math.abs(length - 3 / speed) < 0.2, `${name} is ${length}s long`);
  }
});

test("a file plays to its end, with a clock and a volume", async () => {
  const output = new AudioOutput({ noSubscriber: NoSubscriberBehavior.Play });
  output.start({ url: tone, seek: 1.5, volume: 50 });
  output.setVolume(20);
  const [{ error, played }] = await once(output, "end");
  assert.equal(error, null);
  assert.ok(Math.abs(played - 1.5) < 0.3, `played ${played}s`);
  output.destroy();
});

test("a broken stream says why, without its address", async () => {
  const output = new AudioOutput({ noSubscriber: NoSubscriberBehavior.Play });
  output.start({ url: "http://127.0.0.1:9/secret?sig=abc", volume: 50 });
  const [{ error }] = await once(output, "end");
  assert.ok(error);
  assert.doesNotMatch(error.message, /sig=abc/);
  output.destroy();
});

test("strangers can't make ffmpeg open local files through a list", () => {
  const args = ffmpegArguments({ url: "https://a.b/c.m3u8", headers: { "X-A": "1\r\nCookie: x" } });
  assert.doesNotMatch(args[args.indexOf("-protocol_whitelist") + 1], /file/);
  assert.equal(args[args.indexOf("-headers") + 1], "X-A: 1  Cookie: x\r\n");
});
