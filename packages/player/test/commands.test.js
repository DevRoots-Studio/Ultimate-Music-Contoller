import "./env.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { COMMANDS, parseMessage, slashCommands } from "../src/bot/commands.js";
import { LANGUAGES, translator } from "../src/bot/i18n.js";

const botId = "900000000000000001";
const read = (content, prefix = "") => {
  const parsed = parseMessage(content, { prefix, botId });
  return parsed && { name: parsed.command.name, options: parsed.options, usage: parsed.usage };
};

test("both languages have the same texts with the same placeholders", () => {
  const { en, ar } = LANGUAGES;
  assert.deepEqual(Object.keys(ar).sort(), Object.keys(en).sort());
  const places = (text) => [...text.matchAll(/\{\w+\}/g)].map(([place]) => place).sort();
  for (const key of Object.keys(en)) assert.deepEqual(places(ar[key]), places(en[key]), key);
  assert.equal(translator("ar")("volume.now", { volume: 5 }).includes("5"), true);
});

test("no word starts two commands", () => {
  const words = COMMANDS.flatMap(({ bare, words: list }) => bare ?? list ?? []);
  assert.equal(new Set(words).size, words.length);
});

test("without a prefix only the well-known words work, and only as a command", () => {
  assert.deepEqual(read("play hello world"), {
    name: "play",
    options: { query: "hello world" },
    usage: null,
  });
  assert.equal(read("PLAY x").name, "play");
  assert.equal(read("شغل فيروز").options.query, "فيروز");
  assert.equal(read("v 50%").options.percent, 50);
  assert.equal(read("v 900"), null);
  assert.equal(read("stop it"), null);
  assert.equal(read("clear"), null);
  assert.equal(read("hello"), null);
});

test("with a prefix or a mention all words work and mistakes are explained", () => {
  assert.equal(read("play x", "!"), null);
  assert.equal(read("!clear", "!").name, "clear");
  assert.deepEqual(read("!move 3 1", "!").options, { from: 3, to: 1 });
  assert.equal(read("!move 3", "!").usage, "!move <from> <to>");
  assert.equal(read("!loop song", "!").options.mode, "track");
  assert.equal(read(`<@${botId}> clear`, "!").name, "clear");
  assert.equal(read("<@900000000000000009> clear", "!"), null);
});

test("Discord accepts the slash commands", () => {
  const commands = slashCommands();
  assert.ok(commands.length <= 100);
  for (const { name, description, options } of commands) {
    assert.match(name, /^[a-z]{1,32}$/);
    assert.ok(description.length <= 100);
    const required = options.map((option) => Boolean(option.required));
    assert.deepEqual(
      required,
      required.toSorted((a, b) => b - a),
    );
    for (const option of options) {
      assert.ok(option.description.length <= 100);
      assert.equal("rest" in option || "read" in option, false);
    }
  }
});
