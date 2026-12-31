import "../src/sim/env.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { fillWithDemo } from "../src/demo.js";
import { World } from "../src/sim/World.js";
import { Simulator } from "../src/Simulator.js";

test("the page of the simulator shows a server and lets people use it", async () => {
  const world = await World.create({ bots: 3, spare: 2, controller: true, prefix: "!" });
  await fillWithDemo(world, { coverUrl: (index) => `http://localhost/sim/covers/${index}.svg` });
  const simulator = new Simulator(world);
  const [nora, sam] = [world.owner.id, world.sam.id];
  const messages = (as) => simulator.state(as).channels.flatMap((channel) => channel.messages);

  const before = simulator.state(nora);
  assert.equal(before.server, "Blue Hour");
  assert.deepEqual(before.problems, []);
  assert.deepEqual(
    before.bots.map(({ name }) => name),
    ["Controller", "Echo", "Juniper", "Marlow"],
  );
  assert.equal(world.core.system.stats().subscriptions.total, 5);
  assert.ok(world.core.system.stats().music.playsPerDay.length >= 13);

  const [controller] = before.bots;
  const use = { type: "command", as: nora, channelId: world.text.id, botId: controller.id };
  await simulator.act({ ...use, name: "dashboard" });
  assert.equal(messages(nora).at(-1).isPrivate, true);
  assert.equal(
    messages(sam).some(({ isPrivate }) => isPrivate),
    false,
  );
  await assert.rejects(simulator.act({ ...use, name: "nonsense" }), /no such command/);
  await assert.rejects(simulator.act({ ...use, as: world.bot.id, name: "help" }), /who you are/);

  const redeem = await simulator.act({ ...use, name: "redeem" });
  assert.ok(redeem.dialog.title);
  const dialog = { type: "submit", as: sam, dialogId: redeem.dialog.id, values: {} };
  await assert.rejects(simulator.act(dialog), /gone/, "a dialog belongs to who opened it");

  await simulator.act({ type: "move", as: nora, channelId: null });
  assert.equal(simulator.state(nora).people.find(({ id }) => id === nora).channelId, null);
  await world.close();
});
