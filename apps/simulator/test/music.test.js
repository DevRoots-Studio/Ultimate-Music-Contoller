import "../src/sim/env.js";
import assert from "node:assert/strict";
import { ComponentType } from "discord.js";
import { after, before, describe, test } from "node:test";
import { until, World } from "../src/sim/World.js";
import { secretOf } from "../src/sim/fakes.js";
import { findComponent, textOf, walk } from "../src/sim/SimDiscord.js";

const playing = (bot) => bot.player.current?.title;

describe("one bot", () => {
  let world;
  before(async () => {
    world = await World.create();
    await until(() => world.clients.get(world.bot.id).registered, "commands");
  });
  after(async () => {
    await world.close();
    assert.deepEqual(world.discord.problems, []);
  });

  test("it refuses someone who isn't in a voice channel", async () => {
    const use = await world.command(world.sam, "play", { query: "Queen" });
    assert.match(use.text, /Join a voice channel first/);
    assert.equal(world.bot.player.isActive, false);
  });

  test("play joins, answers and shows the player", async () => {
    world.join(world.sam);
    await world.command(world.sam, "play", { query: "Bohemian" });
    await until(() => world.bot.player.status === "playing", "playing");
    assert.equal(world.bot.channelId, world.voice.id);
    await until(() => /Now playing/.test(world.lastText), "player");
    assert.match(world.lastText, /Bohemian Rhapsody/);
    assert.equal(world.messages.length, 1, "the answer became the player");
    assert.equal(world.discord.voiceStatus.get(world.voice.id), "♪ Bohemian Rhapsody");
  });

  test("a list goes to the queue and the queue can be paged", async () => {
    await world.command(world.sam, "play", { query: "list=25" });
    assert.equal(world.bot.player.upcoming.length, 25);
    const queue = await world.command(world.sam, "queue");
    assert.match(queue.text, /25 songs/);
    assert.match(queue.text, /Page 1 of 3/);
    await world.click(world.sam, "q:page:1", {}, queue.last);
    assert.match(textOf(queue.last.payload), /Page 2 of 3/);
    assert.match(textOf(queue.last.payload), /11\. Song 11/);
  });

  test("a song from the list can be played now, next or removed, also after it moved", async () => {
    const queue = await world.command(world.sam, "queue");
    const item = await world.click(world.sam, "q:item", { values: ["5"] }, queue.last);
    assert.ok(item.last.ephemeralFor);
    const { title } = world.bot.player.upcoming[4];
    world.bot.player.move(5, 9);
    const next = [...JSON.stringify(item.last.payload).matchAll(/q:next:[^"]+/g)][0][0];
    await world.click(world.sam, next, {}, item.last);
    assert.equal(world.bot.player.upcoming[0].title, title);
    const now = next.replace("next", "now");
    await world.click(world.sam, now, {}, item.last);
    await until(() => playing(world.bot) === title, "jump");
    const gone = await world.click(world.sam, now, {}, item.last);
    assert.match(gone.text, /out of date/);
  });

  test("the buttons of the player work", async () => {
    await world.command(world.sam, "nowplaying");
    const { player } = world.bot;
    await until(() => player.status === "playing");
    await world.click(world.sam, "m:toggle");
    assert.equal(player.isPaused, true);
    await until(() => /Resume/.test(textOf(world.player.payload)), "paused player");
    await world.click(world.sam, "m:toggle");
    assert.equal(player.isPaused, false);
    await world.click(world.sam, "m:forward");
    await until(() => player.status === "playing");
    assert.ok(player.position >= 10);
    await world.click(world.sam, "m:loop");
    assert.equal(player.loop, "track");
    await world.click(world.sam, "m:loop");
    await world.click(world.sam, "m:loop");
    assert.equal(player.loop, "off");
    const before = playing(world.bot);
    const skipped = await world.click(world.sam, "m:skip");
    assert.match(skipped.text, /Skipped/);
    await until(() => player.status === "playing" && playing(world.bot) !== before);
    await until(() => findComponent(world.player.payload, "m:previous")?.disabled === false);
    await world.click(world.sam, "m:previous");
    await until(() => playing(world.bot) === before, "previous");
    await world.click(world.sam, "m:shuffle");
    const auto = await world.click(world.sam, "m:autoplay");
    assert.match(auto.text, /Autoplay is on/);
    await world.click(world.sam, "m:autoplay");
  });

  test("volume and effect in one dialog", async () => {
    const { player } = world.bot;
    await until(() => player.status === "playing");
    const opened = await world.click(world.sam, "m:sound");
    const done = await world.discord.submit(opened, { volume: "0", effect: "nightcore" });
    assert.match(done.text, /Nightcore/);
    assert.equal(player.volume, 0);
    assert.equal(player.filter, "nightcore");
    const again = await world.click(world.sam, "m:sound");
    assert.equal(again.modal.components[0].component.value, "0");
    const wrong = await world.discord.submit(again, { volume: "abc", effect: "off" });
    assert.match(wrong.text, /0 to 150/);
    assert.equal(player.volume, 0);
  });

  test("a time can be typed", async () => {
    const { player } = world.bot;
    await until(() => player.status === "playing");
    const opened = await world.click(world.sam, "m:seek");
    const done = await world.discord.submit(opened, { time: "1:05" });
    assert.match(done.text, /1:05/);
    await until(() => player.status === "playing");
    assert.ok(player.position >= 65);
    const bad = await world.command(world.sam, "seek", { time: "later" });
    assert.match(bad.text, /Give a time/);
  });

  test("songs can be saved and played again", async () => {
    const saved = await world.click(world.sam, "m:like");
    assert.match(saved.text, /Saved/);
    const list = await world.command(world.sam, "favorites");
    const menu = [...JSON.stringify(list.last.payload).matchAll(/list-[\w-]+:pick/g)][0][0];
    const count = world.bot.player.upcoming.length;
    await world.click(world.sam, menu, { values: ["0"] }, list.last);
    assert.equal(world.bot.player.upcoming.length, count + 1);
    const history = await world.command(world.sam, "history");
    assert.match(history.text, /Played recently/);
  });

  test("search shows results to choose from", async () => {
    const found = await world.command(world.sam, "search", { query: "music" });
    assert.match(found.text, /Results for/);
    const none = await world.command(world.sam, "search", { query: "nothing" });
    assert.match(none.text, /Nothing has played|No/i);
  });

  test("a slow source is still answered in time", async () => {
    const use = await world.command(world.sam, "play", { query: "slow song" });
    assert.match(use.text, /slow song/);
  });

  test("a song that doesn't play is skipped with a word about it", async () => {
    await world.command(world.sam, "stop");
    await world.command(world.sam, "play", { query: "broken song" });
    await until(() =>
      world.messages.some((message) => /can't be played/.test(textOf(message.payload))),
    );
    await until(() => !world.bot.player.isActive);
  });

  test("a stream that breaks off continues at the same place and is announced once", async () => {
    await world.command(world.sam, "play", { query: "Around the World" });
    const { player } = world.bot;
    await until(() => player.status === "playing");
    const plays = world.core.player.listHistory(world.discord.guild.id, 60).length;
    player.output.advance(100);
    player.output.end(new Error("reset"));
    await until(() => player.status === "playing" && player.position >= 100, "recovery");
    assert.equal(playing(world.bot), "Around the World");
    await world.command(world.sam, "seek", { time: "0" });
    await until(() => player.status === "playing");
    assert.equal(world.core.player.listHistory(world.discord.guild.id, 60).length, plays);
  });

  test("music waits when everyone leaves and goes on when someone returns", async () => {
    const { player } = world.bot;
    world.join(world.sam, null);
    await until(() => player.isPaused, "pause");
    world.join(world.sam);
    await until(() => player.status === "playing", "resume");
  });

  test("when the queue ends the player says so and leaves no dead buttons", async () => {
    await world.command(world.sam, "nowplaying");
    const message = world.player;
    const { player } = world.bot;
    player.output.advance(player.current.duration);
    player.output.end();
    await until(() => /queue is finished/.test(textOf(message.payload)), "finish");
    assert.equal(world.discord.voiceStatus.get(world.voice.id), "");
  });

  test("someone in another channel can't disturb", async () => {
    await world.command(world.sam, "play", { query: "Time" });
    world.join(world.lina, world.other);
    const use = await world.command(world.lina, "skip");
    assert.match(use.text, /I'm playing in/);
    const busy = await world.command(world.lina, "play", { query: "So What" });
    assert.match(busy.text, /busy/);
    world.join(world.lina, null);
  });

  test("commands work in chat, in both languages, but chatting isn't a command", async () => {
    await world.command(world.sam, "stop");
    await world.say(world.sam, "play Feeling Good");
    await until(() => playing(world.bot) === "Feeling Good");
    await world.say(world.sam, "وقف");
    await until(() => world.bot.player.isPaused);
    await world.say(world.sam, "كمل");
    await until(() => !world.bot.player.isPaused);
    await world.say(world.sam, "stop talking please");
    await world.say(world.sam, "clear");
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(playing(world.bot), "Feeling Good");
    await world.say(world.sam, "stop");
    await until(() => !world.bot.player.isActive);
  });

  test("kicking the bot ends the music", async () => {
    await world.command(world.sam, "play", { query: "Time" });
    await until(() => world.bot.player.status === "playing");
    world.discord.moveTo(world.bot.id, null);
    await until(() => !world.bot.player.isActive);
  });

  test("a failed voice connection is told and leaves the bot usable", async () => {
    world.bot.voice.failures = 1;
    const use = await world.command(world.sam, "play", { query: "Time" });
    assert.match(use.text, /couldn't connect/);
    await world.command(world.sam, "play", { query: "Time" });
    await until(() => world.bot.player.status === "playing");
    world.other.denied.add(world.bot.id);
    await world.command(world.sam, "stop");
    world.join(world.sam, world.other);
    const denied = await world.command(world.sam, "play", { query: "Time" });
    assert.match(denied.text, /can't join/);
    world.other.denied.clear();
    world.join(world.sam);
  });

  test("DJ role: others add songs and vote", async () => {
    const dj = world.discord.addRole("DJ");
    const refused = await world.command(world.sam, "settings");
    assert.match(refused.text, /manage this server/);
    const opened = await world.command(world.owner, "settings");
    const saved = await world.discord.submit(opened, { locale: "en", dj: dj.id, announce: true });
    assert.match(saved.text, /Saved/);

    world.join(world.lina);
    world.join(world.owner);
    await world.command(world.owner, "play", { query: "Fairuz" });
    await world.command(world.sam, "play", { query: "Time" });
    await until(() => world.bot.player.status === "playing");
    const stop = await world.command(world.sam, "stop");
    assert.match(stop.text, /Only people with/);
    const vote = await world.command(world.sam, "skip");
    assert.match(vote.text, /1 of 2 votes/);
    const twice = await world.command(world.sam, "skip");
    assert.match(twice.text, /1 of 2 votes/);
    const second = await world.command(world.lina, "skip");
    assert.match(second.text, /Skipped/);
    world.sam.roles.add(dj.id);
    await until(() => world.bot.player.status === "playing");
    const allowed = await world.command(world.sam, "stop");
    assert.match(allowed.text, /Stopped/);
  });

  test("Arabic everywhere after one setting", async () => {
    const opened = await world.command(world.owner, "settings");
    await world.discord.submit(opened, { locale: "ar", dj: [], announce: false });
    await world.command(world.sam, "play", { query: "list=30" });
    for (const name of ["help", "queue", "nowplaying", "ping", "favorites"]) {
      const use = await world.command(world.sam, name);
      assert.match(use.text, /[\u0600-\u06FF]/, name);
      if (name === "queue") assert.match(use.text, /صفحة 1 من 3/);
    }
    assert.equal(
      world.core.player.getSettings(world.bot.id, world.discord.guild.id).djRoleId,
      null,
    );
  });
});

describe("without the newest components", () => {
  test("everything is still reachable", async () => {
    const world = await World.create();
    world.core.settings.update({ newComponents: false });
    world.join(world.sam);
    await world.command(world.sam, "play", { query: "Time" });
    await until(() => world.bot.player.status === "playing");
    await world.command(world.sam, "nowplaying");
    await world.command(world.sam, "help");
    const used = world.messages.flatMap(({ payload }) =>
      [...walk(payload.components)].map((node) => node.type),
    );
    const newest = [ComponentType.Collapsible, ComponentType.OverflowMenu];
    assert.equal(
      used.some((type) => newest.includes(type)),
      false,
    );
    await world.click(world.sam, "m:leave");
    assert.equal(world.bot.channelId, null);
    world.core.settings.update({ newComponents: true });
    await world.close();
    assert.deepEqual(world.discord.problems, []);
  });
});

describe("several bots", () => {
  let world;
  before(async () => {
    world = await World.create({ bots: 3, prefix: "!" });
  });
  after(async () => {
    await world.close();
    assert.deepEqual(world.discord.problems, []);
  });

  test("one of them answers, the next one takes the next channel", async () => {
    world.join(world.sam);
    world.join(world.lina, world.other);
    await world.say(world.sam, "!play Time");
    await until(() => world.bots[0].player.status === "playing");
    await world.say(world.lina, "!play So What");
    await until(() => world.bots[1].player.status === "playing");
    assert.equal(world.bots[0].channelId, world.voice.id);
    assert.equal(world.bots[1].channelId, world.other.id);
    assert.equal(world.bots[2].player.isActive, false);
    await world.say(world.lina, "!skip");
    await until(() => !world.bots[1].player.isActive);
    assert.equal(world.bots[0].player.isActive, true);
  });

  test("a slash command to a busy bot is passed to a free one", async () => {
    const use = await world.command(
      world.lina,
      "play",
      { query: "Fairuz" },
      { bot: world.bots[0] },
    );
    assert.match(use.text, /I'm busy, so/);
    await until(() => world.bots.filter((bot) => bot.player.isActive).length === 2);
  });

  test("a new prefix and an end take effect at once", async () => {
    await world.core.subscriptions.setPrefix(world.subscriptionId, "?", { by: world.owner.id });
    assert.equal(world.bots[0].subscription.prefix, "?");
    await world.core.subscriptions.freeze(world.subscriptionId, { by: world.system.id });
    assert.equal(world.fleet.bots.size, 0);
    assert.equal(world.discord.clients.size, 0);
    await world.core.subscriptions.unfreeze(world.subscriptionId, { by: world.system.id });
    assert.equal(world.fleet.bots.size, 3);
  });

  test("music continues after a restart", async () => {
    // The end above stopped this bot while it played, so it went on by itself.
    await until(() => world.bots[0].player.status === "playing");
    await world.command(world.sam, "stop");
    await world.command(world.sam, "play", { query: "Enta Omri" });
    const [bot] = world.bots;
    await until(() => bot.player.status === "playing");
    bot.player.output.advance(600);
    await world.fleet.restart(bot.id);
    const again = world.bots[0];
    assert.notEqual(again, bot);
    await until(() => again.player.status === "playing", "continuing");
    assert.equal(playing(again), "Enta Omri");
    assert.ok(again.player.position >= 600);
  });

  test("a bot that can't log in is reported and starts with a new token", async () => {
    const [{ id }] = world.bots;
    const refused = Object.assign(new Error("An invalid token was provided."), {
      code: "TokenInvalid",
    });
    world.loginErrors.set(id, refused);
    await assert.rejects(world.fleet.restart(id));
    assert.match(world.fleet.statusOf(id).error, /invalid token/);
    assert.equal(world.core.tokens.get(id).state, "broken");
    world.loginErrors.clear();
    await world.fleet.reconcile();
    assert.equal(world.fleet.isRunning(id), false, "a refused token isn't tried again");
    await world.core.tokens.replaceSecret(id, secretOf(id), { by: world.system.id });
    assert.equal(world.fleet.isRunning(id), true);
  });

  test("a bot leaves servers that don't belong to it", async () => {
    const [bot] = world.bots;
    let left = false;
    const stranger = { id: "300000000000000099", leave: async () => (left = true) };
    bot.client.emit("guildCreate", stranger);
    await until(() => left);
    const [entry] = world.core.audit.list({ limit: 1 });
    assert.match(entry.action, /outside the subscription/);
  });
});
