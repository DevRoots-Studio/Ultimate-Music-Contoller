import "../src/sim/env.js";
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { createApp } from "@umc/api/app.js";
import { readConfig } from "@umc/api/config.js";
import { until, World } from "../src/sim/World.js";

/** The dashboard's side of the API, with bots that run. */
describe("the API with running bots", () => {
  let world;
  let app;
  let base;
  let bot;

  /** A signed-in browser. */
  async function signIn(person) {
    const login = await fetch(`${base}/auth/login?as=${person.id}`, { redirect: "manual" });
    const start = login.headers.get("set-cookie").split(";")[0];
    const { pathname, search } = new URL(login.headers.get("location"));
    const done = await fetch(new URL(pathname + search, base), {
      redirect: "manual",
      headers: { cookie: start },
    });
    const cookie = /umc_session=[^;]+/.exec(done.headers.get("set-cookie"))[0];
    return async (path, body) => {
      const response = await fetch(base + path, {
        method: body ? "POST" : "GET",
        headers: { cookie, "x-requested-with": "umc", "content-type": "application/json" },
        body: body && JSON.stringify(body),
      });
      return { status: response.status, body: await response.json().catch(() => null), response };
    };
  }

  before(async () => {
    world = await World.create({ bots: 1 });
    const config = readConfig({ API_AUTH_MOCK_DISCORD: "true" });
    app = await createApp(world.core, { ...config, dashboardFiles: "none" });
    await app.listen(0, "127.0.0.1");
    base = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1`;
    bot = `/bots/${world.bot.id}`;
  });
  after(async () => {
    await app.close();
    await world.close();
    assert.deepEqual(world.discord.problems, []);
  });

  test("someone starts music in a voice channel from the browser", async () => {
    const owner = await signIn(world.owner);
    const { player } = (await owner(`${bot}/player`)).body;
    assert.deepEqual(
      player.channels.map(({ name }) => name),
      ["Lounge", "Gaming"],
    );
    const missing = await owner(`${bot}/player`, { action: "play", query: "Bohemian" });
    assert.match(missing.body.error.message, /Choose a voice channel/);
    const text = await owner(`${bot}/player`, {
      ...{ action: "play", query: "Bohemian", channelId: world.text.id },
    });
    assert.equal(text.status, 400);

    const channelId = world.voice.id;
    world.join(world.sam);
    await owner(`${bot}/player`, { action: "play", query: "Bohemian", channelId });
    await owner(`${bot}/player`, { action: "play", query: "list=5" });
    await until(() => world.bot.player.status === "playing", "the song");
    const now = (await owner(`${bot}/player`)).body.player;
    assert.equal(now.current.title, "Bohemian Rhapsody");
    assert.deepEqual([now.upcoming.length, now.listeners], [5, 1]);
  });

  test("every control works, and wrong input is explained", async () => {
    const owner = await signIn(world.owner);
    const send = async (action, value, more) =>
      (await owner(`${bot}/player`, { action, value, ...more })).body;
    assert.equal((await send("toggle")).player.status, "paused");
    assert.equal((await send("toggle")).player.status, "playing");
    assert.equal((await send("volume", 500)).player.volume, 150);
    assert.equal(world.core.player.getSettings(world.bot.id, world.discord.guild.id).volume, 150);
    assert.equal((await send("loop", "queue")).player.loop, "queue");
    await send("loop", "off");
    assert.match((await send("filter", "loud")).error.message, /sound effect/);
    assert.equal((await send("filter", "bass")).player.filter, "bass");
    assert.equal((await send("autoplay", true)).player.autoplay, true);
    await send("autoplay", false);
    const moved = await send("move", 5, { to: 1 });
    assert.equal(moved.player.upcoming[0].title, "Song 5");
    assert.equal((await send("remove", 1)).player.upcoming.length, 4);
    assert.match((await send("remove", 9)).error.message, /queue has changed/);
    await send("jump", 2);
    await until(() => world.bot.player.current?.title === "Song 2", "the jump");
    await send("previous");
    await until(() => world.bot.player.current?.title === "Bohemian Rhapsody", "back");
    await until(() => world.bot.player.status === "playing", "playing");
    assert.ok((await send("seek", 60)).player.position >= 60);
    assert.equal((await send("clear")).player.upcoming.length, 0);
    assert.equal((await send("stop")).player.status, "idle");
    assert.match((await send("explode")).error.message, /Unknown action/);
  });

  test("a stranger can't listen in or control", async () => {
    const sam = await signIn(world.sam);
    assert.equal((await sam(`${bot}/player`)).status, 403);
    assert.equal((await sam(`${bot}/player`, { action: "stop" })).status, 403);
  });

  test("open pages hear about changes, but only about what they may see", async () => {
    const heard = { owner: "", sam: "" };
    const stops = [];
    for (const name of ["owner", "sam"]) {
      const { reader } = await listen(await signIn(world[name]));
      stops.push(() => reader.cancel());
      void (async () => {
        for await (const part of parts(reader)) heard[name] += part;
      })();
    }
    const owner = await signIn(world.owner);
    await owner(`${bot}/player`, { action: "volume", value: 40 });
    await until(() => heard.owner.includes('"player"'), "the event");
    await owner(`/subscriptions/${world.subscriptionId}/stop`, {});
    await until(() => heard.owner.includes('"bot"'), "the event of the bot");
    assert.doesNotMatch(heard.sam, /data:/);
    for (const stop of stops) await stop();

    const { body } = await owner(`/subscriptions/${world.subscriptionId}`);
    assert.equal(body.bots[0].online, false);
    assert.equal(body.serverName, "Test server", "the name stays although no bot is there");
  });

  /** An event stream never ends, so it isn't read as JSON. */
  async function listen(browser) {
    const { json } = Response.prototype;
    Response.prototype.json = async () => null;
    try {
      const { response } = await browser("/events");
      assert.equal(response.headers.get("content-type"), "text/event-stream");
      return { reader: response.body.getReader() };
    } finally {
      Response.prototype.json = json;
    }
  }

  async function* parts(reader) {
    const decoder = new TextDecoder();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      yield decoder.decode(value);
    }
  }
});
