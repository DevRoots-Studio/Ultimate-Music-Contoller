import "../src/sim/env.js";
import assert from "node:assert/strict";
import { ComponentType } from "discord.js";
import { after, before, describe, test } from "node:test";
import { botIdOf, secretOf } from "../src/sim/fakes.js";
import { findComponent, textOf, walk } from "../src/sim/SimDiscord.js";
import { until, World } from "../src/sim/World.js";

const shown = (use) => textOf(use.last?.payload);
const idsOf = (use) => [...walk(use.last?.payload)].map((node) => node.custom_id).filter(Boolean);

/** Presses something in the message that an earlier use has on the screen. */
const press = (world, person, use, id, input) => world.discord.click(use.last, person, id, input);

/** Opens a dialog from the message and sends it. */
async function fill(world, person, use, id, answers, input) {
  const opened = await press(world, person, use, id, input);
  assert.ok(opened.modal, `${id} opens a dialog, got: ${opened.text}`);
  return world.discord.submit(opened, answers);
}

describe("customers", () => {
  let world;
  let sub;
  const subscription = () => world.core.subscriptions.get(sub);

  before(async () => {
    world = await World.create({ bots: 2, spare: 3, controller: true });
    sub = world.subscriptionId;
  });
  after(async () => {
    await world.close();
    assert.deepEqual(world.discord.problems, []);
  });

  test("the commands are registered once", () => {
    const names = world.controller.client.registered.map((command) => command.name);
    assert.deepEqual(names.sort(), [
      ...["dashboard", "help", "ping", "redeem", "redeem-history", "system"],
    ]);
  });

  test("someone without a subscription is told how to get one", async () => {
    const use = await world.manage(world.sam, "dashboard");
    assert.match(shown(use), /You don't have a subscription yet/);
    assert.equal(use.last.ephemeralFor, world.sam.id);
  });

  test("the owner sees the bots and no tools of system owners", async () => {
    const use = await world.manage(world.owner, "dashboard");
    assert.match(shown(use), /Test server/);
    assert.match(shown(use), /2\. /);
    assert.equal(
      idsOf(use).some((id) => id.startsWith("sub.extend")),
      false,
    );
    assert.equal(
      idsOf(use).some((id) => id.startsWith("sub.freeze")),
      true,
    );
  });

  test("all bots stop, start and restart", async () => {
    const use = await world.manage(world.owner, "dashboard");
    await press(world, world.owner, use, `sub.stop:${sub}`);
    assert.match(shown(use), /2 bots stopped/);
    assert.equal(world.fleet.statistics().online, 0);
    await press(world, world.owner, use, `sub.start:${sub}`);
    assert.match(shown(use), /2 bots started/);
    assert.equal(world.fleet.statistics().online, 2);
    await press(world, world.owner, use, `sub.restart:${sub}`);
    assert.match(shown(use), /2 bots restarted/);
    assert.equal(world.fleet.statistics().online, 2);
  });

  test("invites have a link for every bot", async () => {
    const use = await world.manage(world.owner, "dashboard");
    await press(world, world.owner, use, `sub.invites:${sub}`);
    const links = [...walk(use.last.payload)].filter((node) => node.url);
    assert.equal(links.length, 2);
    assert.match(links[0].url, new RegExp(`guild_id=${world.discord.guild.id}`));
  });

  test("a prefix can be set, and a wrong one is explained", async () => {
    const use = await world.manage(world.owner, "dashboard");
    const wrong = await fill(world, world.owner, use, `sub.prefix:${sub}`, { prefix: "a b" });
    assert.match(wrong.text, /without spaces/);
    await fill(world, world.owner, use, `sub.prefix:${sub}`, { prefix: "!" });
    assert.match(shown(use), /now start with !/);
    assert.equal(subscription().prefix, "!");
    await fill(world, world.owner, use, `sub.prefix:${sub}`, { prefix: "" });
    assert.equal(subscription().prefix, "");
  });

  test("an admin can run the bots but not what belongs to the owner", async () => {
    const use = await world.manage(world.owner, "dashboard");
    await press(world, world.owner, use, `sub.admins:${sub}`);
    await press(world, world.owner, use, `sub.admin-add:${sub}`, { values: [world.bot.id] });
    assert.match(shown(use), /A bot can't be an admin/);
    await press(world, world.owner, use, `sub.admin-add:${sub}`, { values: [world.lina.id] });
    assert.match(shown(use), /is now an admin/);

    const lina = await world.manage(world.lina, "dashboard");
    assert.match(shown(lina), /Test server/);
    assert.equal(
      idsOf(lina).some((id) => /admins|prefix|freeze|transfer/.test(id)),
      false,
    );
    const { client } = world.controller;
    const forged = await world.discord.forge(client, world.lina, world.text, `sub.freeze:${sub}`, {
      isDialog: true,
    });
    assert.match(forged.text, /Only the owner/);
    assert.equal(subscription().status, "active");

    await press(world, world.owner, use, `sub.admin-remove:${sub}`, { values: [world.lina.id] });
    assert.match(shown(use), /no longer an admin/);
    const late = await press(world, world.lina, lina, `sub.stop:${sub}`);
    assert.match(late.text, /don't have access/);
    assert.equal(world.fleet.statistics().online, 2);
  });

  test("a bot gets a new look, and the picture gets a lasting address", async () => {
    const id = world.bot.id;
    const use = await world.manage(world.owner, "dashboard");
    await press(world, world.owner, use, "bot.view", { values: [id] });
    const { fetch } = globalThis;
    const upload = "https://cdn.discordapp.com/ephemeral-attachments/1/2/cat.png?ex=1";
    const png = Buffer.from("89504e470d0a1a0a", "hex");
    globalThis.fetch = async () => new Response(png, { headers: { "content-type": "image/png" } });
    try {
      await fill(world, world.owner, use, `bot.look:${id}`, {
        name: "Night Radio",
        avatar: [{ id: "1", url: upload }],
      });
    } finally {
      globalThis.fetch = fetch;
    }
    assert.match(shown(use), /Saved/);
    assert.match(shown(use), /Night Radio/);
    const { avatarUrl } = world.core.bots.getProfile(id);
    assert.match(avatarUrl, /\/avatars\//);

    await fill(world, world.owner, use, `bot.copy:${id}`, { parts: ["picture"] });
    assert.match(shown(use), /Copied to 1 other bot/);
  });

  test("status, activity and channel are saved", async () => {
    const { id } = world.bot;
    const use = await world.manage(world.owner, "dashboard");
    await press(world, world.owner, use, "bot.view", { values: [id] });
    await fill(world, world.owner, use, `bot.behaviour:${id}`, {
      ...{ status: "IDLE", activity: "the rain", type: "LISTENING", channel: world.voice.id },
    });
    assert.match(shown(use), /Listening to: the rain/);
    await until(() => world.bot.channelId === world.voice.id, "waiting in the channel");
    // Clearing the channel lets the bot go again.
    await fill(world, world.owner, use, `bot.behaviour:${id}`, { channel: [], activity: "" });
    assert.equal(world.core.bots.getProfile(id).permChannelId, null);
  });

  test("one bot stops and stays off", async () => {
    const { id } = world.bot;
    const use = await world.manage(world.owner, "dashboard");
    await press(world, world.owner, use, "bot.view", { values: [id] });
    await press(world, world.owner, use, `bot.stop:${id}`);
    assert.match(shown(use), /Switched off/);
    await press(world, world.owner, use, `bot.start:${id}`);
    assert.match(shown(use), /The bot is online/);
  });

  test("freezing asks first, stops the time and is possible once", async () => {
    const use = await world.manage(world.owner, "dashboard");
    await fill(world, world.owner, use, `sub.freeze:${sub}`, {});
    assert.match(shown(use), /Nothing was changed/);
    assert.equal(subscription().status, "active");
    await fill(world, world.owner, use, `sub.freeze:${sub}`, { sure: true });
    assert.equal(subscription().status, "frozen");
    assert.equal(world.fleet.statistics().online, 0);
    await press(world, world.owner, use, `sub.unfreeze:${sub}`);
    assert.equal(subscription().status, "active");
    assert.equal(findComponent(use.last.payload, `sub.freeze:${sub}`).disabled, true);
  });

  test("a code gives time to a subscription, once per person", async () => {
    const { code } = world.core.licenses.create({ duration: "7d", maxUses: 5, maxBotsPerUse: 3 });
    const before = new Date(subscription().endsAt);
    const use = await world.manage(world.owner, "redeem", { code: code.toLowerCase() });
    assert.match(shown(use), /3 music bots.* for .*7 days/s);
    await press(world, world.owner, use, `redeem.into:${code}`, { values: [sub] });
    assert.match(shown(use), /1 new bot came with it/);
    assert.equal(new Date(subscription().endsAt) - before, 7 * 86_400_000);

    const again = await world.manage(world.owner, "redeem", { code });
    const refused = await press(world, world.owner, again, `redeem.into:${code}`, {
      values: [sub],
    });
    assert.match(refused.text, /already used/);
  });

  test("a code starts a subscription, also from a private conversation", async () => {
    const { code } = world.core.licenses.create({ duration: "1mo", maxBotsPerUse: 1 });
    const direct = world.discord.addChannel("Sam and the controller", { direct: true });
    const opened = await world.manage(world.sam, "redeem", {}, direct);
    const use = await world.discord.submit(opened, { code });
    const dialog = await press(world, world.sam, use, `redeem.new:${code}`);
    await world.discord.submit(dialog, { server: "123456789012345678" });
    assert.match(shown(use), /1 music bot is ready/);
    const [own] = world.core.subscriptions.listForUser(world.sam.id);
    assert.equal(own.guildId, "123456789012345678");
    const history = await world.manage(world.sam, "redeem-history", {}, direct);
    assert.match(shown(history), new RegExp(code));
  });

  test("a wrong code is explained", async () => {
    const use = await world.manage(world.sam, "redeem", { code: "UMC-NOPE" });
    assert.match(use.text, /doesn't exist/);
  });

  test("a subscription can be given away, but not to a bot", async () => {
    const use = await world.manage(world.owner, "dashboard");
    const id = `sub.transfer:${sub}`;
    const wrong = await fill(world, world.owner, use, id, { user: world.bot.id, sure: true });
    assert.match(wrong.text, /Choose a person/);
    await fill(world, world.owner, use, id, { user: world.lina.id, sure: true });
    assert.equal(subscription().ownerId, world.lina.id);
    assert.match(shown(use), /You don't have a subscription yet/);
  });

  test("help and ping answer everyone", async () => {
    const help = await world.manage(world.sam, "help");
    assert.match(shown(help), /How it works/);
    assert.doesNotMatch(shown(help), /For system owners/);
    assert.match((await world.manage(world.sam, "ping")).text, /Discord answers in 42 ms/);
  });

  test("a button from an older version is explained", async () => {
    const { client } = world.controller;
    const use = await world.discord.forge(client, world.sam, world.text, "old_button_7");
    assert.match(use.text, /older version/);
  });
});

describe("permissions", () => {
  let world;
  before(async () => {
    world = await World.create({ bots: 1, spare: 1, controller: true });
  });
  after(async () => {
    await world.close();
    assert.deepEqual(world.discord.problems, []);
  });

  /** Everything that can be stored, to see that a refused action left no trace. */
  const snapshot = () => {
    const { db } = world.core;
    return JSON.stringify(
      ["subscriptions", "subscription_admins", "bots", "bot_profiles", "tokens", "license_codes"]
        .concat("license_usage")
        .map((table) => db.all(`SELECT * FROM ${table}`)),
    );
  };

  const attack = async (person, name, target) => {
    const { client } = world.controller;
    const uses = [];
    for (const isDialog of [false, true]) {
      for (const [id, values] of [
        [`${name}:${target}`, [target]],
        [name, [target]],
      ]) {
        uses.push(await world.discord.forge(client, person, world.text, id, { values, isDialog }));
      }
    }
    return uses;
  };

  test("every action refuses people without access, whatever they send", async () => {
    const { actions } = world.controller.router;
    const before = snapshot();
    let checked = 0;
    for (const [name, { access, on }] of actions) {
      if (access === "everyone") continue;
      const target = on === "bot" ? world.bot.id : world.subscriptionId;
      // The owner of a subscription is a stranger for everything of the system.
      for (const person of access === "system" ? [world.sam, world.owner] : [world.sam]) {
        for (const use of await attack(person, name, target)) {
          assert.equal(use.modal, null, `${name} opened a dialog`);
          assert.match(use.text, /don't have access|Only system owners/, name);
          checked += 1;
        }
      }
    }
    assert.ok(checked > 150, `${checked} attempts`);
    assert.equal(snapshot(), before);
    const system = await world.manage(world.owner, "system");
    assert.match(system.text, /Only system owners/);
  });

  test("an unknown subscription looks the same as a foreign one", async () => {
    const [use] = await attack(world.sam, "sub.view", "sub-unknown");
    assert.match(use.text, /don't have access/);
  });
});

describe("system owners", () => {
  let world;
  let sub;
  let use;
  const press_ = (id, input) => press(world, world.system, use, id, input);
  const fill_ = (id, answers, input) => fill(world, world.system, use, id, answers, input);
  const find = (person) => world.core.subscriptions.listForUser(person.id)[0];

  before(async () => {
    world = await World.create({ bots: 1, spare: 4, controller: true });
    sub = world.subscriptionId;
    use = await world.manage(world.system, "system");
  });
  after(async () => {
    await world.close();
    assert.deepEqual(world.discord.problems, []);
  });

  test("the overview has the numbers", () => {
    assert.match(shown(use), /1 of 1 online/);
    assert.match(shown(use), /4 free of 5/);
  });

  test("a subscription is made, found, changed and deleted", async () => {
    await press_("subs.list");
    await fill_("subs.create", { owner: world.sam.id, duration: "7d", bots: "2" });
    assert.match(shown(use), /Subscription with 2 bots created/);
    const { id } = find(world.sam);
    await fill_(`sub.extend:${id}`, { duration: "1d" });
    assert.match(shown(use), /Time added: 1 day/);
    await fill_(`sub.reduce:${id}`, { duration: "2d" });
    await fill_(`sub.limit:${id}`, { amount: "3" });
    assert.match(shown(use), /3 bots now/);
    await fill_(`sub.provision:${id}`, { amount: "1" });
    assert.equal(world.core.bots.listBySubscription(id).length, 3);
    const refused = await fill_(`sub.extend:${id}`, { duration: "soon" });
    assert.match(refused.text, /duration|time/i);

    await fill_(`sub.cancel:${id}`, { sure: true });
    assert.match(shown(use), /Cancelled/);
    await fill_(`sub.restore:${id}`, {});
    assert.match(shown(use), /The subscription is back/);

    await press_("subs.list");
    await fill_("subs.search", { search: world.sam.id });
    assert.match(shown(use), /Search/);
    assert.equal(findComponent(use.last.payload, "sub.view").options.length, 1);
    await press_(`subs.filter:${world.sam.id}`, { values: ["frozen"] });
    assert.match(shown(use), /Nothing was found/);
    await press_("subs.list");
    await press_("sub.view", { values: [id] });
    await fill_(`sub.delete:${id}`, { sure: true });
    assert.match(shown(use), /3 tokens back in stock/);
    assert.equal(find(world.sam), undefined);
  });

  test("many subscriptions have pages", async () => {
    for (let index = 0; index < 11; index += 1) {
      await world.core.subscriptions.create({
        ...{ ownerId: world.lina.id, guildId: world.discord.guild.id, duration: "3d" },
        ...{ maxBots: 1, bots: 0 },
      });
    }
    use = await world.manage(world.system, "system");
    await press_("subs.list");
    assert.match(shown(use), /Page 1/);
    await press_("subs.list:all::1");
    assert.match(shown(use), /Page 2/);
    const home = await world.manage(world.lina, "dashboard");
    assert.match(shown(home), /11 subscriptions/);
    await press(world, world.lina, home, "home.page:1");
    assert.match(shown(home), /Page 2 of 2/);
  });

  test("a bot gets another account, moves and is removed", async () => {
    const [free] = world.core.tokens.list("available");
    const other = find(world.lina).id;
    use = await world.manage(world.system, "system");
    await press_("subs.list");
    await fill_("subs.search", { search: sub });
    await press_("sub.view", { values: [sub] });
    await press_("bot.view", { values: [world.bot.id] });
    await fill_(`bot.account:${world.bot.id}`, { token: free.clientId });
    assert.match(shown(use), /The account was changed/);
    await fill_(`bot.move:${free.clientId}`, { target: other });
    assert.match(shown(use), /The bot moved/);
    assert.equal(world.core.bots.get(free.clientId).subscriptionId, other);
    await fill_(`bot.remove:${free.clientId}`, { sure: true });
    assert.match(shown(use), /was removed/);
    assert.equal(world.core.bots.listBySubscription(other).length, 0);
  });

  test("tokens are added, refused, switched off, renewed and deleted without being shown", async () => {
    use = await world.manage(world.system, "system");
    await press_("token.list");
    const id = botIdOf(50);
    await fill_("token.add", { tokens: `${secretOf(id)}\nnonsense` });
    assert.match(shown(use), /1 token added/);
    assert.match(shown(use), /Line 2/);
    assert.equal(JSON.stringify(use.last.payload).includes(secretOf(id)), false);
    world.api.refused.add(id);
    await press_("token.check");
    assert.match(shown(use), /Discord refuses 1/);
    await press_("token.view", { values: [id] });
    assert.match(shown(use), /Refused by Discord/);
    world.api.refused.delete(id);
    await fill_(`token.renew:${id}`, { token: secretOf(id) });
    assert.match(shown(use), /The new token works/);
    await press_(`token.off:${id}`);
    await press_(`token.on:${id}`);
    await fill_(`token.delete:${id}`, { sure: true });
    assert.match(shown(use), /The token was deleted/);
    await press_("token.filter", { values: ["invalid"] });
    assert.match(shown(use), /There are no tokens here/);
  });

  test("codes are made, switched off and deleted", async () => {
    use = await world.manage(world.system, "system");
    await press_("license.list");
    await fill_("license.create", { duration: "1mo", bots: "2", valid: "30d", note: "For Sam" });
    assert.match(shown(use), /The code is ready/);
    assert.match(shown(use), /For Sam/);
    const [{ code }] = world.core.licenses.list();
    await press_(`license.off:${code}`);
    const refused = await world.manage(world.sam, "redeem", { code });
    assert.match(refused.text, /switched off/);
    await fill_(`license.delete:${code}`, { sure: true });
    assert.equal(world.core.licenses.list().length, 0);
  });

  test("settings are saved, and several owners stay chosen", async () => {
    use = await world.manage(world.system, "system");
    await fill_("system.settings", {
      ...{ owners: [world.system.id, world.lina.id], locale: "ar", color: "112233" },
    });
    assert.match(shown(use), /The settings are saved/);
    assert.equal(world.core.settings.all().accentColor, "#112233");
    const opened = await press_("system.settings");
    const owners = [...walk(opened.modal)].find((node) => node.custom_id === "owners");
    assert.equal(owners.default_values.length, 2);
    await world.discord.submit(opened, { owners: [world.system.id], locale: "en", color: "" });
    assert.equal(world.core.access.isSystemOwner(world.lina.id), false);
  });

  test("logs go to a channel, and not to one where the bot can't write", async () => {
    const logs = world.discord.addChannel("logs");
    use = await world.manage(world.system, "system");
    await press_("logs.list");
    await press_("logs.open", { values: ["high"] });
    logs.denied.add(world.controller.client.user.id);
    await press_("logs.set:high", { values: [logs.id] });
    assert.match(shown(use), /can't write in that channel/);
    logs.denied.clear();
    await press_("logs.set:high", { values: [logs.id] });
    assert.match(shown(use), /goes to/);
    world.core.subscriptions.setPrefix(sub, "?", { by: world.system.id });
    await until(() => logs.messages.length > 0, "the log message");
    await press_("logs.open", { values: ["high"] });
    await press_("logs.off:high");
    assert.match(shown(use), /switched off/);
  });

  test("the audit log can be paged and filtered", async () => {
    use = await world.manage(world.system, "system");
    await press_("audit.list");
    const older = idsOf(use).find((id) => /^audit\.list::\d+$/.test(id));
    const first = shown(use);
    await press_(older);
    assert.notEqual(shown(use), first);
    await press_("audit.filter", { values: ["code_generates"] });
    assert.match(shown(use), /Licence created/);
    assert.doesNotMatch(shown(use), /Prefix changed/);
  });

  test("a backup is made and a reset needs the word", async () => {
    use = await world.manage(world.system, "system");
    await press_("system.upkeep");
    assert.match(shown(use), /no contradictions/);
    await press_("system.backup");
    assert.match(shown(use), /The backup is ready/);
    await fill_("system.reset", { scope: "subscriptions", word: "yes" });
    assert.match(shown(use), /Nothing was deleted/);
    assert.ok(world.core.subscriptions.find(sub));
    await fill_("system.reset", { scope: "subscriptions", word: "RESET" });
    assert.match(shown(use), /Deleted: Subscriptions and bots/);
    assert.equal(world.core.subscriptions.find(sub), null);
    assert.equal(world.fleet.statistics().online, 0);
    assert.equal(world.core.tokens.stock().assigned, 0);
  });
});

test("everything also fits without the newest components", async () => {
  const world = await World.create({ bots: 12, controller: true });
  world.core.settings.update({ newComponents: false });
  try {
    const { system } = world;
    const use = await world.manage(system, "system");
    const modern = [ComponentType.Collapsible, ComponentType.OverflowMenu];
    const check = () =>
      assert.equal(
        [...walk(use.last.payload)].some((node) => modern.includes(node.type)),
        false,
      );
    check();
    await press(world, system, use, "subs.list");
    await press(world, system, use, "sub.view", { values: [world.subscriptionId] });
    check();
    assert.ok(findComponent(use.last.payload, `sub.delete:${world.subscriptionId}`));
    await press(world, system, use, `sub.view:${world.subscriptionId}:1`);
    assert.match(shown(use), /Page 2 of 2/);
    await press(world, system, use, "bot.view", { values: [world.bots[11].id] });
    check();
    await world.manage(world.sam, "help");
  } finally {
    world.core.settings.update({ newComponents: true });
    await world.close();
  }
  assert.deepEqual(world.discord.problems, []);
});
