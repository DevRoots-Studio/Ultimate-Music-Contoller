import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { ALICE, BOB, GUILD, OWNER, botId, createCore, secretOf, settle } from "./setup.js";

let core;
afterEach(() => core?.close());

const subscribe = (options = {}) =>
  core.subscriptions.create({
    ownerId: ALICE,
    guildId: GUILD,
    duration: "30d",
    maxBots: 1,
    ...options,
  });

test("tokens are checked, encrypted and renewed", async () => {
  core = await createCore({ tokens: 1 });
  await assert.rejects(core.tokens.add("nonsense"), /doesn't look like/);
  core.discord.refused.add(botId(2));
  await assert.rejects(core.tokens.add(secretOf(botId(2))), /refuses this token/);

  const { ciphertext } = core.db.get("SELECT secret_ciphertext AS ciphertext FROM tokens");
  assert.doesNotMatch(ciphertext, /TTTT/);
  await subscribe();
  assert.equal(core.tokens.secretFor(botId(1)), secretOf(botId(1)));

  const renewed = await core.tokens.replaceSecret(
    botId(1),
    secretOf(botId(1)).replace(/b+$/, "c".repeat(30)),
    { by: OWNER },
  );
  assert.equal(renewed.renewed, true);
  assert.equal(renewed.token.state, "assigned");
  assert.ok(core.fleet.calls.some(([call]) => call === "restart"));
  await assert.rejects(core.tokens.replaceSecret(botId(1), secretOf(botId(7))), /belongs to/);
});

test("several tokens at once report each result", async () => {
  core = await createCore();
  core.discord.withoutIntent.add(botId(2));
  const results = await core.tokens.addMany(
    `${secretOf(botId(1))}\nwrong\n${secretOf(botId(2))}\n${secretOf(botId(1))}`,
  );
  assert.deepEqual(
    results.map((result) => result.ok),
    [true, false, true],
  );
  assert.match(results[2].warnings[0], /Message Content/);
});

test("the health check finds refused tokens, tells once and never blames an outage", async () => {
  core = await createCore({ tokens: 5 });
  await subscribe();
  core.discord.offline = true;
  assert.deepEqual(await core.tokens.checkAll(), { checked: 5, broken: 0, unreachable: 5 });
  core.discord.offline = false;
  core.discord.refused.add(botId(1));
  assert.equal((await core.tokens.checkAll()).broken, 1);
  await settle();
  assert.equal(core.tokens.get(botId(1)).state, "broken");
  const told = core.notifications.list({ type: "TOKEN_BROKEN" }).length;
  await core.tokens.checkAll();
  assert.equal(core.notifications.list({ type: "TOKEN_BROKEN" }).length, told);
  assert.throws(() => core.tokens.secretFor(botId(1)), /broken/);
});

test("switching off a used token stops its bot and it can come back", async () => {
  core = await createCore({ tokens: 1 });
  await subscribe();
  await core.tokens.setState(botId(1), "disabled", { by: OWNER });
  assert.equal(core.fleet.running.size, 0);
  assert.equal((await core.tokens.setState(botId(1), "available")).state, "assigned");
  assert.throws(() => core.tokens.remove(botId(1)), /runs bot/);
});

test("a bot's place can take a free account, or swap with another bot", async () => {
  core = await createCore({ tokens: 3 });
  const first = (await subscribe()).subscription;
  const second = (await subscribe({ ownerId: BOB })).subscription;
  await core.bots.updateProfile(botId(1), { name: "Radio" }, { by: ALICE });
  core.player.updateSettings(botId(1), GUILD, { volume: 30, locale: "ar" });
  core.player.updateSettings(botId(2), GUILD, { volume: 60 });
  core.player.updateSettings(botId(3), GUILD, { volume: 5 });

  await core.bots.replaceAccount(botId(1), botId(3));
  assert.equal(core.player.getSettings(botId(3), GUILD).volume, 30);
  assert.equal(core.player.getSettings(botId(1), GUILD).volume, 80);
  assert.equal(core.bots.get(botId(3)).subscriptionId, first.id);
  assert.equal(core.bots.getProfile(botId(3)).name, "Radio");
  assert.equal(core.tokens.get(botId(1)).state, "available");

  await core.bots.replaceAccount(botId(3), botId(2));
  assert.equal(core.bots.get(botId(2)).subscriptionId, first.id);
  assert.equal(core.bots.get(botId(3)).subscriptionId, second.id);
  assert.equal(core.player.getSettings(botId(2), GUILD).locale, "ar");
  assert.equal(core.player.getSettings(botId(3), GUILD).volume, 60);
  assert.equal(core.system.validate().ok, true);
  assert.deepEqual([...core.fleet.running].sort(), [botId(2), botId(3)]);
});

test("moving respects the limit of the target", async () => {
  core = await createCore({ tokens: 3 });
  const first = (await subscribe({ maxBots: 2 })).subscription;
  const second = (await subscribe()).subscription;
  await assert.rejects(core.bots.move(botId(1), second.id), /limited to 1/);
  core.subscriptions.setMaxBots(second.id, 2);
  await core.bots.move(botId(1), second.id);
  assert.equal(core.bots.listBySubscription(second.id).length, 2);
  assert.equal(core.bots.listBySubscription(first.id).length, 1);
});

test("a stopped bot stays stopped until someone starts it", async () => {
  core = await createCore({ tokens: 1 });
  const { subscription } = await subscribe();
  await core.bots.stop(botId(1));
  await core.subscriptions.extend(subscription.id, "1d");
  assert.equal(core.fleet.running.size, 0);
  assert.equal((await core.bots.start(botId(1))).online, true);
  await core.subscriptions.cancel(subscription.id);
  await assert.rejects(core.bots.start(botId(1)), /cancelled/);
});

test("a profile is checked before it is saved", async () => {
  core = await createCore({ tokens: 2 });
  await subscribe({ maxBots: 2 });
  await assert.rejects(core.bots.updateProfile(botId(1), { name: "x" }), /at least 2/);
  await assert.rejects(core.bots.updateProfile(botId(1), { avatarUrl: "http://a.b/c" }), /https/);
  await assert.rejects(core.bots.updateProfile(botId(1), { token: "x" }), /Unknown/);
  await core.bots.updateProfile(botId(1), { name: "Radio", activity: "Jazz" });
  assert.equal((await core.bots.copyProfile(botId(1), ["activity"])).updated, 1);
  assert.equal(core.bots.getProfile(botId(2)).activity, "Jazz");
  assert.equal(core.bots.getProfile(botId(2)).name, null);
});

test("a licence makes a subscription and is spent once per person", async () => {
  core = await createCore({ tokens: 4 });
  const { code } = core.licenses.create({
    duration: "1mo",
    maxUses: 2,
    maxBotsPerUse: 2,
    by: OWNER,
  });
  assert.match(code, /^UMC(-[A-Z2-9]{4}){3}$/);
  const { subscription, botIds } = await core.licenses.redeemNew({
    code: code.toLowerCase(),
    guildId: GUILD,
    ownerId: ALICE,
    bots: 1,
    by: ALICE,
  });
  assert.equal(botIds.length, 1);
  assert.equal(subscription.maxBots, 2);
  await assert.rejects(
    core.licenses.redeemNew({ code, guildId: GUILD, ownerId: ALICE, by: ALICE }),
    /already used/,
  );
  await core.licenses.redeemNew({ code, guildId: GUILD, ownerId: BOB, by: BOB });
  assert.equal(core.licenses.get(code).status, "used");
  assert.throws(() => core.licenses.remove(code), /history/);
});

test("a code isn't spent when there are no bots for it", async () => {
  core = await createCore({ tokens: 1 });
  const { code } = core.licenses.create({ duration: "1mo", maxBotsPerUse: 2 });
  await assert.rejects(
    core.licenses.redeemNew({ code, guildId: GUILD, ownerId: ALICE, by: ALICE }),
    /stock/,
  );
  assert.equal(core.licenses.get(code).usedCount, 0);
  assert.equal(core.subscriptions.list().length, 0);
});

test("a licence brings back an ended subscription and fills new places", async () => {
  core = await createCore({ tokens: 3 });
  const { subscription } = await subscribe();
  await core.subscriptions.cancel(subscription.id);
  const { code } = core.licenses.create({ duration: "1mo", maxBotsPerUse: 3 });
  const result = await core.licenses.redeemInto({
    code,
    subscriptionId: subscription.id,
    by: ALICE,
  });
  assert.equal(result.subscription.status, "active");
  assert.equal(result.subscription.maxBots, 3);
  assert.equal(result.botIds.length, 2);
  assert.equal(core.fleet.running.size, 3);
});

test("a reset makes a backup first and frees the tokens", async (t) => {
  core = await createCore({ tokens: 2 });
  await subscribe({ maxBots: 2 });
  t.mock.method(core.system, "backup", async () => ({ name: "b.sqlite", size: 1 }));
  await assert.rejects(core.system.reset("everything"), /Choose one of/);
  const { changes } = await core.system.reset("subscriptions", { by: OWNER });
  assert.equal(changes.bots, 2);
  assert.equal(core.tokens.stock().available, 2);
  assert.equal(core.system.backup.mock.callCount(), 1);
  assert.equal(core.system.validate().ok, true);
});

test("favourites, history and sessions of the player", async () => {
  core = await createCore();
  const song = { url: "https://youtu.be/a", title: "A", duration: 10 };
  assert.equal(core.player.toggleFavorite(ALICE, song), "added");
  assert.equal(core.player.toggleFavorite(ALICE, song), "removed");
  core.player.recordPlay({ botId: botId(1), guildId: GUILD, userId: ALICE, ...song });
  assert.equal(core.player.topTracks()[0].plays, 1);
  core.player.saveSession({
    botId: botId(1),
    guildId: GUILD,
    voiceChannelId: "1",
    state: { songs: [song] },
  });
  assert.equal(core.player.takeSessions(botId(1))[0].state.songs[0].title, "A");
  assert.deepEqual(core.player.takeSessions(botId(1)), []);
  assert.equal(
    core.player.updateSettings(botId(1), GUILD, { volume: 50, autoplay: true }).autoplay,
    true,
  );
});
