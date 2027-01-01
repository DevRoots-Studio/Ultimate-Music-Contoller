import { findCommand, parseMessage, slashCommands } from "@umc/player/bot/commands.js";
import { FILTERS } from "@umc/player/engine/filters.js";
import { describe, expect, test } from "vitest";
import { COMMANDS } from "../src/data/commands";
import { EFFECTS } from "../src/data/effects";
import { planWithBreak } from "../src/data/freeze";
import { clock, EXAMPLES, waveform } from "../src/data/tracks";

describe("what the page promises", () => {
  test("the bots know every command, in both languages", () => {
    const slash = new Set(slashCommands().map(({ name }) => `/${name}`));
    for (const { what, slash: name, english, arabic } of COMMANDS) {
      expect(slash, what).toContain(name);
      const real = findCommand(name.slice(1));
      expect(real, name).toBeDefined();
      for (const word of [english, arabic]) {
        const said = parseMessage(word, { prefix: "", botId: "1" });
        expect(said?.command, word).toBe(real);
      }
    }
  });

  test("the bots have every effect except the one that needs a real song", () => {
    const shown = EFFECTS.map(({ id }) => id as string);
    expect([...shown, "soft"].toSorted()).toEqual(Object.keys(FILTERS).toSorted());
  });
});

describe("the examples", () => {
  test("a frozen plan ends later by the length of the break", () => {
    const plan = planWithBreak(new Date("2027-01-01T12:00:00Z"), 14);
    expect(plan.end.toISOString()).toBe("2027-02-14T12:00:00.000Z");
    expect(plan.before + plan.pause + plan.after).toBeCloseTo(1);
  });

  test("a song always has the same picture, and every bar fits in it", () => {
    for (const { id } of EXAMPLES) {
      const bars = waveform(id, 110);
      expect(bars).toHaveLength(110);
      expect(bars).toEqual(waveform(id, 110));
      expect(Math.min(...bars)).toBeGreaterThanOrEqual(0.12);
      expect(Math.max(...bars)).toBeLessThanOrEqual(1);
    }
  });

  test("times are written like in the player", () => {
    expect([0, 9.9, 74, 600].map(clock)).toEqual(["0:00", "0:09", "1:14", "10:00"]);
  });
});
