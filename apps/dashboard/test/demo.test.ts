import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Changed, License, PlayerState, Stats, SubscriptionDetails } from "@umc/api/contract";
import { beforeEach, describe, expect, test } from "vitest";
import { findRoute, pretendServer, routesOf } from "../demo/server";
import { World } from "../demo/world";

const SRC = path.join(import.meta.dirname, "../src");

/** Each request that a file of the dashboard sends, with "x" for what is filled in later. */
function requestsIn(file: string): string[] {
  const code = readFileSync(path.join(SRC, file), "utf8");
  const bases = [...code.matchAll(/const path = `([^`]+)`/g)].map(([, base]) => base!);
  const calls = [
    ...[...code.matchAll(/\bapi\s*\.(\w+)(?:<[^(]*>)?\(\s*(path\b|["`][^"`]+["`])/g)].map(
      ([, method, address]) => [method!.toUpperCase(), address!] as const,
    ),
    ...[...code.matchAll(/load<[^(]*>\(\s*\[[^\]]*\],\s*(["`][^"`]+["`])/g)].map(
      ([, address]) => ["GET", address!] as const,
    ),
  ];
  return calls.flatMap(([method, address]) => {
    const text = address === "path" ? "${path}" : address.slice(1, -1);
    return (text.startsWith("${path}") ? bases : [""]).map((base) =>
      `${method} ${text.replace("${path}", base)}`
        .replace(/\?.*$/, "")
        .replace(/\$\{[^}]*\}/g, "x"),
    );
  });
}

describe("the example on the website", () => {
  let world: World;
  let ask: <T>(
    method: string,
    address: string,
    body?: object,
  ) => Promise<T & { httpStatus: number }>;
  beforeEach(() => {
    world = new World();
    const server = pretendServer(
      routesOf(world, () => {}),
      () => {},
    );
    ask = async (method, address, body) => {
      const answer = await server(`http://example/api/v1${address}`, {
        method,
        body: JSON.stringify(body ?? {}),
      });
      const content = answer.status === 204 ? {} : await answer.json();
      return Object.assign(content, { httpStatus: answer.status });
    };
  });

  test("answers everything that the dashboard asks", () => {
    const routes = routesOf(world, () => {});
    const requests = readdirSync(SRC, { recursive: true, encoding: "utf8" })
      .filter((file) => /\.tsx?$/.test(file))
      .flatMap(requestsIn);
    expect(requests.length).toBeGreaterThan(60);
    // "start", "stop" and the like are filled in while it runs.
    const answers = (request: string) => {
      const [method, address] = request.split(" ") as [string, string];
      const last = ["x", "start", "stop", "extend"];
      return last.some((word) => findRoute(routes, method, address.replace(/x$/, word)));
    };
    expect(requests.filter((request) => !answers(request))).toEqual([]);
  });

  test("numbers on the overview fit the lists", async () => {
    const stats = await ask<Stats>("GET", "/system/stats");
    expect(stats.bots.total).toBe(world.bots.length);
    expect(stats.tokens.assigned).toBe(world.bots.length);
    expect(stats.subscriptions).toMatchObject({ active: 3, frozen: 1, cancelled: 1, expiring: 1 });
  });

  test("the player does what its buttons say", async () => {
    const address = `/bots/${world.bots[0]!.id}/player`;
    const send = async (command: object) =>
      (await ask<{ player: PlayerState }>("POST", address, command)).player;
    const before = (await ask<{ player: PlayerState }>("GET", address)).player;
    expect(before).toMatchObject({ status: "playing", upcomingTotal: 3 });
    expect((await send({ action: "toggle" })).status).toBe("paused");
    const next = await send({ action: "skip" });
    expect(next).toMatchObject({ status: "playing", current: { title: "Window Seat" } });
    expect((await send({ action: "previous" })).current!.title).toBe("Paper Boats");
    const added = await send({ action: "play", query: "My own song" });
    expect(added.upcoming.at(-1)!.title).toBe("My own song");
    expect((await send({ action: "move", value: 4, to: 1 })).upcoming[0]!.title).toBe(
      "My own song",
    );
    expect(await send({ action: "stop" })).toMatchObject({ status: "idle", upcomingTotal: 0 });
  });

  test("a code can be created, redeemed once, and then it's used up", async () => {
    const wish = { duration: "1mo", bots: 2, uses: 1 };
    const { code } = await ask<License>("POST", "/licenses", wish);
    const guildId = "123456789012345678";
    const { subscription } = await ask<Changed>("POST", "/redeem", { code, guildId });
    expect(subscription).toMatchObject({ guildId, botCount: 2, isRunning: true });
    expect((await ask("POST", "/redeem/check", { code })).httpStatus).toBe(422);
    expect((await ask("POST", "/licenses", { ...wish, duration: "soon" })).httpStatus).toBe(422);
  });

  test("freezing stops the bots and keeps the time", async () => {
    const { id, endsAt } = world.subscriptions[0]!;
    await ask("POST", `/subscriptions/${id}/freeze`);
    const frozen = await ask<SubscriptionDetails>("GET", `/subscriptions/${id}`);
    expect(frozen).toMatchObject({ status: "frozen", isRunning: false });
    expect(frozen.bots.some(({ online }) => online)).toBe(false);
    await ask("POST", `/subscriptions/${id}/unfreeze`);
    expect(world.subscriptions[0]!.endsAt >= endsAt).toBe(true);
  });

  test("what someone enters as a token isn't kept", async () => {
    await ask("POST", "/tokens", { tokens: "a-real-token" });
    expect(JSON.stringify(world.tokens)).not.toContain("a-real-token");
  });
});
