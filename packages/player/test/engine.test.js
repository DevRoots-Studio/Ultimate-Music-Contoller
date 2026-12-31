import assert from "node:assert/strict";
import { EventEmitter, once } from "node:events";
import { afterEach, beforeEach, test } from "node:test";
import { GuildPlayer } from "../src/engine/GuildPlayer.js";

class FakeOutput extends EventEmitter {
  playedSeconds = 0;
  started = [];
  start(options) {
    this.playedSeconds = 0;
    this.started.push(options);
  }
  end(played, error = null) {
    this.emit("end", { played, error });
  }
  stop() {}
  pause() {}
  resume() {}
  setVolume() {}
  destroy() {}
}

const song = (name, extra = {}) => ({ url: `u:${name}`, title: name, duration: 100, ...extra });
const tick = () => new Promise((resolve) => setImmediate(resolve));

let output;
let player;
let asked;
let broken;
beforeEach(() => {
  output = new FakeOutput();
  asked = [];
  broken = new Set();
  player = new GuildPlayer({
    output,
    stream: async (track, options) => {
      asked.push([track.title, options?.fresh ?? false]);
      if (broken.has(track.title)) throw new Error("no stream");
      return { url: `s:${track.title}` };
    },
    related: async (track) => song(`like ${track.title}`),
  });
});
afterEach(() => player.destroy());

const playing = () => player.current?.title;

test("plays in order, prepares the next song and finishes", async () => {
  player.add([song("a"), song("b")]);
  await tick();
  assert.equal(playing(), "a");
  assert.deepEqual(
    asked.map(([title]) => title),
    ["a", "b"],
  );
  output.end(100);
  await tick();
  assert.equal(playing(), "b");
  const finished = once(player, "finish");
  output.end(97);
  await finished;
  assert.equal(player.status, "idle");
  assert.deepEqual(
    player.history.map((track) => track.title),
    ["a", "b"],
  );
});

test("a stream that breaks continues at the same second with a new address", async () => {
  player.add([song("a")]);
  await tick();
  output.end(40, new Error("reset"));
  await tick();
  assert.equal(playing(), "a");
  assert.equal(output.started.at(-1).seek, 40);
  assert.deepEqual(asked.at(-1), ["a", true]);
});

test("a song that never plays is skipped and reported", async () => {
  broken.add("a");
  const failed = [];
  player.on("fail", (track) => failed.push(track.title));
  player.add([song("a"), song("b")]);
  await tick();
  await tick();
  await tick();
  assert.deepEqual(failed, ["a"]);
  assert.equal(playing(), "b");
});

test("a queue where nothing plays stops instead of running forever", async () => {
  const names = Array.from({ length: 8 }, (_, index) => `x${index}`);
  names.forEach((name) => broken.add(name));
  const finished = once(player, "finish");
  player.setLoop("queue");
  player.add(names.map((name) => song(name)));
  await finished;
  assert.equal(player.status, "idle");
});

test("loops, skip and previous", async () => {
  player.add([song("a"), song("b"), song("c")]);
  await tick();
  player.setLoop("track");
  output.end(100);
  await tick();
  assert.equal(playing(), "a");
  player.skip();
  await tick();
  assert.equal(playing(), "b", "skip leaves a looped song");
  assert.equal(player.previous(), true);
  await tick();
  assert.equal(playing(), "a");
  assert.deepEqual(
    player.upcoming.map((track) => track.title),
    ["b", "c"],
  );
  player.setLoop("queue");
  player.skip(2);
  await tick();
  assert.equal(playing(), "c");
  assert.deepEqual(
    player.upcoming.map((track) => track.title),
    ["b", "a"],
  );
});

test("seek and effects keep the place in the song", async () => {
  player.add([song("a")]);
  await tick();
  assert.equal(player.seek(30), 30);
  await tick();
  output.playedSeconds = 10;
  assert.equal(player.position, 40);
  player.setFilter("nightcore");
  await tick();
  assert.equal(output.started.at(-1).seek, 40);
  output.playedSeconds = 8;
  assert.equal(player.position, 50, "a faster song passes faster");
  assert.equal(player.seek(5_000), 99);
  assert.equal(player.setFilter("constructor"), false);
});

test("autoplay adds a similar song and a person's choice goes first", async () => {
  player.setAutoplay(true);
  player.add([song("a")]);
  await tick();
  output.end(100);
  await tick();
  await tick();
  assert.equal(playing(), "like a");
  assert.equal(player.current.requestedBy, null);
  output.end(100);
  player.add([song("mine")]);
  await tick();
  await tick();
  assert.equal(playing(), "mine");
});

test("stopping while a stream is on its way keeps it silent", async () => {
  player.add([song("a"), song("b")]);
  player.stop();
  await tick();
  assert.equal(output.started.length, 0);
  assert.equal(player.isActive, false);
});

test("editing the queue uses the numbers people see", async () => {
  player.add(["a", "b", "c", "d"].map((name) => song(name)));
  assert.equal(player.remove(1).title, "b");
  assert.equal(player.remove(9), null);
  player.move(2, 1);
  assert.deepEqual(
    player.upcoming.map((track) => track.title),
    ["d", "c"],
  );
  assert.equal(player.clear(), 2);
});

test("a snapshot continues where it was", async () => {
  player.add([song("a"), song("b")]);
  await tick();
  output.playedSeconds = 33;
  const saved = JSON.parse(JSON.stringify(player.snapshot()));
  player.stop();
  player.restore(saved);
  await tick();
  assert.equal(output.started.at(-1).seek, 33);
  assert.equal(player.upcoming[0].title, "b");
});
