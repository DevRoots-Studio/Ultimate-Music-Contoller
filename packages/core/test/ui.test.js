import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { ComponentType, MessageFlags } from "discord.js";
import Config from "../src/config/config.js";
import * as ui from "../src/ui/kit.js";
import { parseDuration, shiftDate } from "../src/utils/helpers.js";

afterEach(() => {
  Config.DISCORD.NEW_COMPONENTS = true;
});

test("text from users can't format, mention or link", () => {
  assert.equal(
    ui.plain("**[x](https://a.b)** @everyone"),
    "\\*\\*\\[x\\]\\(https://a.b\\)\\*\\* @\u200beveryone",
  );
  assert.doesNotMatch(ui.plain("<@123> <#4>"), /<[@#]/);
  assert.equal(ui.linked("a", "javascript:alert(1)"), "a");
});

test("less used actions go into a menu, or become buttons without the new components", () => {
  const menu = [{ label: "More", items: [{ id: "x", label: "Delete", danger: true }] }];
  const buttons = [ui.button({ id: "a", label: "A" })];
  const modern = ui.actions(buttons, menu);
  assert.equal(modern.components.at(-1).type, ComponentType.OverflowMenu);
  assert.equal(modern.components.at(-1).groups[0].components[0].style, 2);
  Config.DISCORD.NEW_COMPONENTS = false;
  const classic = ui.actions(buttons, menu);
  assert.equal(classic[0].components.length, 2);
  assert.equal(classic[0].components[1].type, ComponentType.Button);
});

test("messages never ping and leave out what is empty", () => {
  const message = ui.message(
    ui.card("brand", ui.text("a"), null, ui.select({ id: "s", options: [] })),
  );
  assert.equal(message.flags, MessageFlags.IsComponentsV2);
  assert.deepEqual(message.allowedMentions, { parse: [] });
  assert.equal(message.components[0].components.length, 1);
});

test("a page that no longer exists becomes the last one", () => {
  assert.deepEqual(ui.paginate([1, 2, 3], 9, 2), { page: 1, pages: 2, items: [3] });
  assert.equal(ui.pager({ id: "p", page: 0, pages: 1 }), null);
});

test("durations use the calendar", () => {
  assert.deepEqual(parseDuration("1mo"), { value: 1, unit: "months" });
  assert.equal(shiftDate("2027-01-31T00:00:00Z", "1mo").toISOString().slice(0, 10), "2027-02-28");
  assert.throws(() => parseDuration("soon"));
});
