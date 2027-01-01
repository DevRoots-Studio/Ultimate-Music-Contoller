import { QueryClient } from "@tanstack/react-query";
import { describe, expect, test } from "vitest";
import { refresh } from "../src/lib/data";
import {
  browserName,
  count,
  formatAgo,
  formatClock,
  formatSize,
  timeLeft,
  toDate,
} from "../src/lib/format";
import { lastDays, niceTop } from "../src/lib/plays";
import { botState, subscriptionState } from "../src/pages/states";

const NOW = Date.UTC(2027, 0, 10, 12);

describe("dates and numbers", () => {
  test("dates from the database are UTC, others keep their own zone", () => {
    expect(toDate("2027-01-10 12:00:00").getTime()).toBe(NOW);
    expect(toDate("2027-01-10T12:00:00.000Z").getTime()).toBe(NOW);
  });

  test("the time left never sounds longer than it is", () => {
    expect(timeLeft("2027-01-12T11:59:00Z", NOW)).toEqual({ days: 1, text: "1 day" });
    expect(timeLeft("2027-01-10T15:30:00Z", NOW)?.text).toBe("3 hours");
    expect(timeLeft("2027-01-10T12:20:00Z", NOW)?.text).toBe("less than an hour");
    expect(timeLeft("2027-01-10T12:00:00Z", NOW)).toBeNull();
  });

  test("words around numbers", () => {
    expect(formatAgo("2027-01-10T09:00:00Z", NOW)).toBe("3 hours ago");
    expect(formatAgo("2027-01-10T11:59:40Z", NOW)).toBe("just now");
    expect(count(1, "bot")).toBe("1 bot");
    expect(count(1200, "person", "people")).toBe("1,200 people");
    expect([formatClock(59.9), formatClock(254), formatClock(3_661)]).toEqual([
      "0:59",
      "4:14",
      "1:01:01",
    ]);
    expect([formatSize(900), formatSize(5 * 1024 * 1024)]).toEqual(["900 B", "5.0 MB"]);
  });

  test("browsers are told apart although they pretend to be each other", () => {
    const edge =
      "Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36 Edg/140.0";
    expect(browserName(edge)).toBe("Edge on Windows");
    expect(browserName("Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Safari/604.1")).toBe(
      "Safari on iOS",
    );
    expect(browserName(null)).toBe("Unknown browser");
  });
});

describe("the chart", () => {
  test("days without music are there with zero", () => {
    const days = lastDays([{ day: "2027-01-09", plays: 7 }], 3, NOW);
    expect(days).toEqual([
      { day: "2027-01-08", plays: 0 },
      { day: "2027-01-09", plays: 7 },
      { day: "2027-01-10", plays: 0 },
    ]);
  });

  test("the axis ends at a round number that no bar crosses", () => {
    for (const highest of [0, 1, 4, 5, 10, 11, 41, 99, 100, 101, 737, 9_999]) {
      expect(niceTop(highest)).toBeGreaterThanOrEqual(highest);
      expect(Number.isInteger(niceTop(highest) / 2)).toBe(true);
    }
    expect([niceTop(0), niceTop(41), niceTop(101)]).toEqual([4, 50, 200]);
  });
});

describe("states in words", () => {
  const subscription = {
    status: "active",
    endsAt: new Date(Date.now() + 40 * 86_400_000).toISOString(),
  } as Parameters<typeof subscriptionState>[0];

  test("a subscription", () => {
    expect(subscriptionState(subscription).label).toBe("Active");
    const soon = new Date(Date.now() + 3 * 86_400_000).toISOString();
    expect(subscriptionState({ ...subscription, endsAt: soon }).tone).toBe("warn");
    const past = new Date(Date.now() - 1_000).toISOString();
    expect(subscriptionState({ ...subscription, endsAt: past }).label).toBe("Ended");
    expect(subscriptionState({ ...subscription, status: "frozen", endsAt: past }).label).toBe(
      "Frozen",
    );
  });

  test("a bot", () => {
    const bot = { online: true, isInServer: true, listeners: 1, playing: { paused: false } };
    const state = (change: object) =>
      botState({ ...bot, ...change } as Parameters<typeof botState>[0]).label;
    expect(state({})).toBe("Playing for 1 person");
    expect(state({ playing: null })).toBe("Ready");
    expect(state({ isInServer: false })).toBe("Not in the server yet");
    expect(state({ online: false, desiredState: "stopped" })).toBe("Switched off");
    expect(state({ online: false, desiredState: "running" })).toBe("Offline");
  });
});

test("a live event only renews what it is about", () => {
  const client = new QueryClient();
  const keys = [
    ["me"],
    ["bot", "1"],
    ["player", "1"],
    ["player", "2"],
    ["subscription", "a"],
    ["subscription", "b"],
    ["mine"],
    ["admin", "stats"],
    ["admin", "tokens"],
  ];
  const stale = (event: Parameters<typeof refresh>[1]) => {
    for (const key of keys) client.setQueryData(key, {});
    refresh(client, event);
    return keys
      .filter((key) => client.getQueryState(key)?.isInvalidated)
      .map((key) => key.join(" "));
  };
  expect(stale({ type: "player", botId: "1" })).toEqual([
    ...["bot 1", "player 1", "subscription a", "subscription b", "admin stats"],
  ]);
  expect(stale({ type: "change", subscriptionId: "a" })).toEqual([
    ...["subscription a", "mine", "admin stats", "admin tokens"],
  ]);
});
