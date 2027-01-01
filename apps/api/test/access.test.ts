import "reflect-metadata";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { CONTROLLERS } from "../src/app.js";
import { CUSTOMER, FRIEND, OWNER, startServer, STRANGER } from "./server.js";

const METHODS = ["get", "post", "put", "delete", "patch"] as const;

/** Every route with what it asks for, read from the controllers themselves. */
const routes = CONTROLLERS.flatMap((controller) => {
  const base = Reflect.getMetadata("path", controller) as string;
  const prototype = controller.prototype as unknown as Record<string, object>;
  return Object.getOwnPropertyNames(prototype).flatMap((name) => {
    if (name === "constructor") return [];
    const handler = prototype[name]!;
    const path = Reflect.getMetadata("path", handler) as string | undefined;
    if (path === undefined) return [];
    const access = (Reflect.getMetadata("access", handler) ??
      Reflect.getMetadata("access", controller)) as string | undefined;
    const method = METHODS[Reflect.getMetadata("method", handler) as number]!;
    return [{ access, method, path: `/${base}/${path}`.replace(/\/+/g, "/").replace(/\/$/, "") }];
  });
});

let server: Awaited<ReturnType<typeof startServer>>;
beforeAll(async () => {
  server = await startServer();
});
afterAll(() => server.close());

const address = (path: string) =>
  path
    .replace(":subscriptionId", server.subscriptionId)
    .replace(":botId", server.botId)
    .replace(/:\w+/g, "something");

const everything = () =>
  JSON.stringify(
    ["subscriptions", "subscription_admins", "bots", "bot_profiles", "tokens", "license_codes"]
      .concat("system_settings", "api_service_accounts")
      .map((table) => server.core.db.all(`SELECT * FROM ${table}`)),
  );

describe("who may do what", () => {
  test("every route says who may use it", () => {
    expect(routes.length).toBeGreaterThan(55);
    expect(routes.filter((route) => !route.access)).toEqual([]);
    const open = routes.filter((route) => route.access === "public").map((route) => route.path);
    expect(open.sort()).toEqual(["/auth/callback", "/auth/login", "/auth/logout", "/health"]);
  });

  test("nothing works without signing in", async () => {
    for (const { access, method, path } of routes) {
      if (access === "public") continue;
      const response = await request(server.http)
        [method](`/api/v1${address(path)}`)
        .set("x-requested-with", "umc");
      expect([path, response.status]).toEqual([path, 401]);
    }
  });

  test.each([
    ["a stranger", STRANGER, ["admin", "owner", "system"]],
    ["an admin", FRIEND, ["owner", "system"]],
    ["an owner", CUSTOMER, ["system"]],
  ])("%s is refused where more is needed", async (_who, id, forbidden) => {
    const person = await server.as(id);
    const before = everything();
    for (const { access, method, path } of routes) {
      if (!forbidden.includes(access!)) continue;
      const response = await person[method](address(path));
      expect([method, path, response.status]).toEqual([method, path, 403]);
    }
    expect(everything()).toBe(before);
  });

  test("another site can't use the cookie", async () => {
    const { agent } = await server.as(OWNER);
    const response = await agent.post(`/api/v1/subscriptions/${server.subscriptionId}/cancel`);
    expect(response.status).toBe(403);
    expect(server.core.subscriptions.get(server.subscriptionId).status).toBe("active");
  });

  test("an unknown address is a clean 404", async () => {
    const response = await request(server.http).get("/api/v1/nothing");
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
  });
});
