import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { ALICE, BOB, GUILD, OWNER, botId, createCore, secretOf, settle, textOf } from "./setup.js";

const DAY = 86_400_000;
let core;
afterEach(() => core?.close());

const daysLeft = (subscription) =>
  Math.round((new Date(subscription.endsAt).getTime() - Date.now()) / DAY);
const setEnd = (id, offset) =>
  core.db.run("UPDATE subscriptions SET ends_at = ? WHERE id = ?", [
    new Date(Date.now() + offset).toISOString(),
    id,
  ]);

test("creating a subscription fills it from the stock, starts the bots and sends invites", async () => {
  core = await createCore({ tokens: 3 });
  const { subscription, botIds, failed } = await core.subscriptions.create({
    ownerId: ALICE,
    guildId: GUILD,
    duration: "30d",
    maxBots: 2,
    by: OWNER,
  });
  assert.deepEqual(botIds, [botId(1), botId(2)]);
  assert.deepEqual(failed, []);
  assert.equal(daysLeft(subscription), 30);
  assert.deepEqual([...core.fleet.running], botIds);
  assert.equal(core.tokens.stock().available, 1);
  await settle();
  const invite = core.discord.sent.find((message) => message.userId === ALICE);
  assert.match(textOf(invite.payload), /music bots are ready/);
  assert.match(JSON.stringify(invite.payload), /applications\.commands/);
});

test("a subscription isn't created when the stock is too small", async () => {
  core = await createCore({ tokens: 1 });
  await assert.rejects(
    core.subscriptions.create({ ownerId: ALICE, guildId: GUILD, duration: "7d", maxBots: 2 }),
    /Not enough bots in stock/,
  );
  assert.equal(core.subscriptions.list().length, 0);
  assert.equal(core.tokens.stock().available, 1);
});

test("a bot that doesn't start is reported and the subscription stays", async () => {
  core = await createCore({ tokens: 2 });
  core.fleet.broken.add(botId(2));
  const result = await core.subscriptions.create({
    ownerId: ALICE,
    guildId: GUILD,
    duration: "7d",
    maxBots: 2,
  });
  assert.deepEqual(result.failed, [{ botId: botId(2), message: "no start" }]);
  assert.equal(core.bots.listBySubscription(result.subscription.id).length, 2);
});

test("extending adds to the time that is left, or to now when it ran out", async () => {
  core = await createCore({ tokens: 1 });
  const { subscription } = await core.subscriptions.create({
    ownerId: ALICE,
    guildId: GUILD,
    duration: "10d",
    maxBots: 1,
  });
  assert.equal(daysLeft((await core.subscriptions.extend(subscription.id, "5d")).subscription), 15);
  setEnd(subscription.id, -20 * DAY);
  await core.subscriptions.checkExpiry();
  assert.equal(core.subscriptions.get(subscription.id).status, "expired");
  assert.equal(core.fleet.running.size, 0);
  const again = await core.subscriptions.extend(subscription.id, "5d");
  assert.equal(daysLeft(again.subscription), 5);
  assert.equal(again.subscription.status, "active");
  assert.equal(core.fleet.running.size, 1);
});

test("freezing keeps the time that was left and works once", async () => {
  core = await createCore({ tokens: 1 });
  const { subscription } = await core.subscriptions.create({
    ownerId: ALICE,
    guildId: GUILD,
    duration: "10d",
    maxBots: 1,
  });
  await core.subscriptions.freeze(subscription.id, { by: ALICE });
  assert.equal(core.fleet.running.size, 0);
  core.db.run("UPDATE subscriptions SET freeze_started_at = ? WHERE id = ?", [
    new Date(Date.now() - 4 * DAY).toISOString(),
    subscription.id,
  ]);
  const extended = await core.subscriptions.extend(subscription.id, "1d");
  assert.equal(extended.subscription.status, "frozen");
  const thawed = await core.subscriptions.unfreeze(subscription.id);
  assert.equal(daysLeft(thawed.subscription), 15);
  assert.equal(core.fleet.running.size, 1);
  await assert.rejects(core.subscriptions.freeze(subscription.id), /already been frozen once/);
});

test("reducing below nothing ends the subscription", async () => {
  core = await createCore({ tokens: 1 });
  const { subscription } = await core.subscriptions.create({
    ownerId: ALICE,
    guildId: GUILD,
    duration: "10d",
    maxBots: 1,
  });
  assert.equal(daysLeft((await core.subscriptions.reduce(subscription.id, "3d")).subscription), 7);
  const ended = await core.subscriptions.reduce(subscription.id, "1y");
  assert.equal(ended.subscription.status, "expired");
  assert.equal(core.fleet.running.size, 0);
});

test("a cancelled subscription can be restored but not extended", async () => {
  core = await createCore({ tokens: 1 });
  const { subscription } = await core.subscriptions.create({
    ownerId: ALICE,
    guildId: GUILD,
    duration: "10d",
    maxBots: 1,
  });
  await core.subscriptions.cancel(subscription.id);
  await assert.rejects(core.subscriptions.extend(subscription.id, "1d"), /Restore it/);
  const { subscription: back } = await core.subscriptions.restore(subscription.id);
  assert.equal(back.status, "active");
  assert.equal(daysLeft(back), 10);
});

test("each warning goes out once per end date", async () => {
  core = await createCore({ tokens: 1 });
  const { subscription } = await core.subscriptions.create({
    ownerId: ALICE,
    guildId: GUILD,
    duration: "2d",
    maxBots: 1,
  });
  await settle();
  core.discord.sent.length = 0;
  await core.subscriptions.checkExpiry();
  await core.subscriptions.checkExpiry();
  assert.equal(core.discord.sent.length, 1, "the 7-day warning isn't sent after the 3-day one");
  setEnd(subscription.id, DAY / 2);
  await core.subscriptions.checkExpiry();
  assert.equal(core.discord.sent.length, 2);
});

test("a limit can't go below the bots in use and a prefix is checked", async () => {
  core = await createCore({ tokens: 2 });
  const { subscription } = await core.subscriptions.create({
    ownerId: ALICE,
    guildId: GUILD,
    duration: "2d",
    maxBots: 2,
  });
  assert.throws(() => core.subscriptions.setMaxBots(subscription.id, 1), /Remove 1/);
  assert.throws(() => core.subscriptions.setPrefix(subscription.id, "@x"), /prefix/);
  assert.equal(core.subscriptions.setPrefix(subscription.id, "!").prefix, "!");
});

test("access follows owner, admin and system owner, and unknown is refused", async () => {
  core = await createCore({ tokens: 1 });
  const { subscription } = await core.subscriptions.create({
    ownerId: ALICE,
    guildId: GUILD,
    duration: "2d",
    maxBots: 1,
  });
  const target = { subscriptionId: subscription.id };
  assert.throws(() => core.access.require(BOB, "admin", target), { code: "FORBIDDEN" });
  core.subscriptions.addAdmin(subscription.id, BOB, { by: ALICE });
  assert.equal(core.access.require(BOB, "admin", target).id, subscription.id);
  assert.throws(() => core.access.require(BOB, "owner", target), /Only the owner/);
  assert.throws(() => core.access.require(ALICE, "system", target), /system owners/);
  assert.equal(core.access.require(OWNER, "system", { botId: botId(1) }).id, subscription.id);
  assert.throws(() => core.access.require(ALICE, "admin", { subscriptionId: "nope" }), {
    code: "FORBIDDEN",
  });
  assert.throws(() => core.access.require(OWNER, "admin", { subscriptionId: "nope" }), {
    code: "NOT_FOUND",
  });
  assert.throws(() => core.access.requireSystem(undefined), { code: "FORBIDDEN" });
});

test("deleting a subscription gives the tokens back and keeps the history", async () => {
  core = await createCore({ tokens: 2 });
  const { subscription } = await core.subscriptions.create({
    ownerId: ALICE,
    guildId: GUILD,
    duration: "2d",
    maxBots: 2,
  });
  await core.subscriptions.remove(subscription.id, { by: OWNER });
  assert.equal(core.tokens.stock().available, 2);
  assert.equal(core.fleet.running.size, 0);
  assert.ok(core.audit.list({ limit: 50 }).some((row) => row.action === "Subscription deleted"));
  assert.equal(core.system.validate().ok, true);
});

test("a token can't be read back from logs", async () => {
  core = await createCore();
  const secret = secretOf(botId(5));
  core.audit.log({ category: "low", action: "Test", details: { note: `x ${secret} y`, secret } });
  assert.doesNotMatch(JSON.stringify(core.audit.list()), /bbbbbbbbbb/);
});
