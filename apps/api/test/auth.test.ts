import request from "supertest";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { readConfig } from "../src/config.js";
import { ServiceAccounts } from "../src/auth/ServiceAccounts.js";
import { CUSTOMER, OWNER, startServer, STRANGER } from "./server.js";

let server: Awaited<ReturnType<typeof startServer>>;
beforeAll(async () => {
  server = await startServer();
});
afterAll(() => server.close());

describe("signing in", () => {
  test("a browser gets a cookie that scripts can't read, and goes back to its page", async () => {
    const { agent, done } = await server.signIn(CUSTOMER);
    expect(done.headers.location).toBe("http://localhost:3001/bots");
    const cookies = String(done.headers["set-cookie"]);
    expect(cookies).toMatch(/umc_session=[\w-]{43};.*HttpOnly; SameSite=Lax/);
    const me = await agent.get("/api/v1/me").expect(200);
    expect(me.body).toMatchObject({ id: CUSTOMER, isSystemOwner: false });
    const stored = JSON.stringify(server.core.db.all("SELECT * FROM api_sessions"));
    expect(stored).not.toContain(/umc_session=([\w-]+)/.exec(cookies)![1]);
  });

  test("an answer from Discord only counts in the browser that began", async () => {
    const victim = request.agent(server.http);
    const login = await request(server.http).get(`/api/v1/auth/login?as=${STRANGER}`);
    const { pathname, search } = new URL(login.headers.location!);
    const response = await victim.get(pathname + search).expect(303);
    expect(response.headers.location).toMatch(/\/login\?error=/);
    await victim.get("/api/v1/me").expect(401);
  });

  test.each(["https://evil.example", "//evil.example", "/\\evil.example", "javascript:x"])(
    "%s isn't a page to go back to",
    async (page) => {
      const agent = request.agent(server.http);
      const login = await agent.get("/api/v1/auth/login").query({ as: CUSTOMER, page });
      const { pathname, search } = new URL(login.headers.location!);
      const done = await agent.get(pathname + search);
      expect(done.headers.location).toBe("http://localhost:3001/");
    },
  );

  test("signing out ends the session, also for a copied cookie", async () => {
    const { agent, done } = await server.signIn(CUSTOMER);
    const cookie = String(done.headers["set-cookie"]).match(/umc_session=[\w-]+/)![0];
    await agent.post("/api/v1/auth/logout").expect(204);
    await request(server.http).get("/api/v1/me").set("cookie", cookie).expect(401);
  });

  test("someone can end their other sign-ins, but not those of others", async () => {
    const [first, second, other] = [
      await server.as(CUSTOMER),
      await server.as(CUSTOMER),
      await server.as(STRANGER),
    ];
    const list = (await first.get("/me/sessions").expect(200)).body;
    const target = list.find((entry: { isCurrent: boolean }) => !entry.isCurrent);
    await other.delete(`/me/sessions/${target.id}`).expect(404);
    for (const entry of list) {
      if (!entry.isCurrent) await first.delete(`/me/sessions/${entry.id}`).expect(204);
    }
    await second.get("/me").expect(401);
    await first.get("/me").expect(200);
  });

  test("a person who was switched off is out at once and can't come back", async () => {
    const stranger = await server.as(STRANGER);
    const owner = await server.as(OWNER);
    await owner.patch(`/system/users/${STRANGER}`, { disabled: true }).expect(200);
    await stranger.get("/me").expect(401);
    const { done } = await server.signIn(STRANGER);
    expect(done.headers.location).toMatch(/switched\+off/);
    await owner.patch(`/system/users/${OWNER}`, { disabled: true }).expect(403);
    await owner.patch(`/system/users/${STRANGER}`, { disabled: false }).expect(200);
    await (await server.as(STRANGER)).get("/me").expect(200);
  });
});

describe("settings", () => {
  test("signing in without Discord is impossible in production", () => {
    expect(() => readConfig({ NODE_ENV: "production", API_AUTH_MOCK_DISCORD: "true" })).toThrow(
      /Not in production/,
    );
  });

  test("a wrong value stops the start with its name", () => {
    expect(() => readConfig({ API_PORT: "many" })).toThrow(/API_PORT/);
  });

  test("with HTTPS the cookies are only sent over HTTPS", () => {
    expect(readConfig({ API_PUBLIC_URL: "https://music.example" })).toMatchObject({
      isSecure: true,
      dashboardUrl: "https://music.example",
    });
  });
});

describe("programs", () => {
  const make = (id: string, scopes: ("read" | "subscriptions" | "system")[]) => {
    const accounts = new ServiceAccounts(server.core, { clockSkew: 300_000 });
    const { secret } = accounts.create({ id, name: id, scopes }, null);
    return { id, secret };
  };

  test("a signed request works once", async () => {
    const key = make("reader", ["read"]);
    const nonce = "a".repeat(20);
    await server.signed(key, "get", "/system/stats", { nonce }).expect(200);
    const again = await server.signed(key, "get", "/system/stats", { nonce }).expect(401);
    expect(again.body.error.message).toMatch(/already sent/);
  });

  test("a wrong secret, an old request and an unknown program are refused", async () => {
    const key = make("late", ["read"]);
    await server.signed({ ...key, secret: "wrong" }, "get", "/system/stats").expect(401);
    await server.signed({ ...key, id: "nobody" }, "get", "/system/stats").expect(401);
    const timestamp = Date.now() - 600_000;
    await server.signed(key, "get", "/system/stats", { timestamp }).expect(401);
  });

  test("a program only does what its scopes allow", async () => {
    const path = `/subscriptions/${server.subscriptionId}/extend`;
    const body = { duration: "1d" };
    await server.signed(make("only-reads", ["read"]), "post", path, { body }).expect(403);
    const worker = make("worker", ["subscriptions"]);
    const before = server.core.subscriptions.get(server.subscriptionId).endsAt;
    await server.signed(worker, "post", path, { body }).expect(200);
    const after = server.core.subscriptions.get(server.subscriptionId).endsAt;
    expect(Date.parse(after) - Date.parse(before)).toBe(86_400_000);
    await server.signed(worker, "get", "/system/stats").expect(403);
    await server.signed(worker, "get", "/me").expect(403);
    const [entry] = server.core.audit.list({ limit: 1 });
    expect(entry!.userId).toBe("service:worker");
  });

  test("a program can't make a better program", async () => {
    const key = make("strong", ["read", "system"]);
    const body = { id: "better", name: "Better", scopes: ["read"] };
    await server.signed(key, "post", "/system/programs", { body }).expect(403);
  });

  test("a new secret replaces the old one", async () => {
    const owner = await server.as(OWNER);
    const key = make("renewed", ["read"]);
    const { body } = await owner.post("/system/programs/renewed/secret").expect(201);
    await server.signed(key, "get", "/system/stats").expect(401);
    await server.signed({ ...key, secret: body.secret }, "get", "/system/stats").expect(200);
  });
});
