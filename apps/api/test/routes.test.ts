import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { CUSTOMER, FRIEND, GUILD, OWNER, secretOf, startServer, STRANGER } from "./server.js";

type Client = Awaited<ReturnType<Awaited<ReturnType<typeof startServer>>["as"]>>;

let server: Awaited<ReturnType<typeof startServer>>;
let owner: Client;
let customer: Client;
beforeAll(async () => {
  server = await startServer();
  owner = await server.as(OWNER);
  customer = await server.as(CUSTOMER);
});
afterAll(() => server.close());

describe("subscriptions", () => {
  test("everyone sees their own, with what they may do", async () => {
    const friend = await server.as(FRIEND);
    const stranger = await server.as(STRANGER);
    expect((await customer.get("/subscriptions/mine")).body).toMatchObject([
      { id: server.subscriptionId, level: "owner", botCount: 2, isRunning: true },
    ]);
    expect((await friend.get("/subscriptions/mine")).body).toMatchObject([{ level: "admin" }]);
    expect((await stranger.get("/subscriptions/mine")).body).toEqual([]);
  });

  test("the details have people and bots, and nothing about the tokens", async () => {
    const { body, text } = await customer.get(`/subscriptions/${server.subscriptionId}`);
    expect(body).toMatchObject({ owner: { name: "Name of 02" }, admins: [{ id: FRIEND }] });
    expect(body.bots).toHaveLength(2);
    expect(body.bots[0]).toMatchObject({ online: false, profile: { name: null } });
    expect(text).not.toMatch(/token/i);
  });

  test("a system owner makes, finds, changes and deletes one", async () => {
    const made = await owner
      .post("/subscriptions", { ownerId: STRANGER, guildId: GUILD, duration: "7d", bots: 1 })
      .expect(201);
    const { id } = made.body.subscription;
    const found = await owner.get(`/subscriptions?search=${STRANGER}`).expect(200);
    expect(found.body).toMatchObject({ items: [{ id }], hasMore: false });
    await owner.post(`/subscriptions/${id}/limit`, { amount: 2 }).expect(200);
    const added = await owner.post(`/subscriptions/${id}/bots`, { amount: 1 }).expect(201);
    expect(added.body.subscription.bots).toHaveLength(2);
    await owner.post(`/subscriptions/${id}/bots`, { amount: 1 }).expect(409);
    await owner.post(`/subscriptions/${id}/cancel`).expect(200);
    const back = await owner.post(`/subscriptions/${id}/restore`, {}).expect(200);
    expect(back.body.subscription.status).toBe("active");
    await owner.delete(`/subscriptions/${id}`).expect(204);
    await owner.get(`/subscriptions/${id}`).expect(404);
  });

  test("missing input is called missing", async () => {
    const { body } = await owner.post("/licenses", {}).expect(400);
    expect(body.error.fields).toMatchObject({ duration: "This is missing." });
  });

  test("wrong input names the field", async () => {
    const { body } = await owner
      .post("/subscriptions", { ownerId: "me", guildId: GUILD, duration: "7d", bots: 1 })
      .expect(400);
    expect(body.error).toMatchObject({ code: "INVALID", fields: { ownerId: /Discord ID/ } });
    const extra = await customer.patch(`/subscriptions/${server.subscriptionId}`, {
      prefix: "!",
      maxBots: 99,
    });
    expect(extra.status).toBe(400);
  });

  test("an owner freezes once", async () => {
    const path = `/subscriptions/${server.subscriptionId}`;
    expect((await customer.post(`${path}/freeze`)).body.subscription.status).toBe("frozen");
    expect((await customer.post(`${path}/unfreeze`)).body.subscription.status).toBe("active");
    await customer.post(`${path}/freeze`).expect(409);
  });
});

describe("bots", () => {
  test("a look is saved, and a link that isn't HTTPS is refused", async () => {
    const path = `/bots/${server.botId}/profile`;
    const { body } = await customer.patch(path, { activity: "the rain" }).expect(200);
    expect(body.bot.profile.activity).toBe("the rain");
    await customer.patch(path, { avatarUrl: "http://a.example/b.png" }).expect(400);
    await customer.patch(path, { tokenId: 3 }).expect(400);
  });

  test("without the controller, music and restarts say why they don't work", async () => {
    const { body } = await customer.get(`/bots/${server.botId}/player`).expect(200);
    expect(body).toEqual({ player: null });
    const answer = await customer.post(`/bots/${server.botId}/player`, { action: "skip" });
    expect([answer.status, answer.body.error.code]).toEqual([503, "UNAVAILABLE"]);
  });

  test("another account takes a bot's place", async () => {
    const { body } = await owner
      .put(`/bots/${server.botId}/account`, { clientId: server.freeId })
      .expect(200);
    expect(body.bot).toMatchObject({ id: server.freeId, profile: { activity: "the rain" } });
    await owner.put(`/bots/${server.freeId}/account`, { clientId: server.botId }).expect(200);
  });
});

describe("codes", () => {
  test("someone redeems a code for a server and then can't again", async () => {
    const code = (await owner.post("/licenses", { duration: "1mo", bots: 1, uses: 5 })).body.code;
    const stranger = await server.as(STRANGER);
    const offer = await stranger.post("/redeem/check", { code: ` ${code} ` }).expect(200);
    expect(offer.body).toMatchObject({ code, bots: 1 });
    const { body } = await stranger.post("/redeem", { code, guildId: GUILD }).expect(201);
    expect(body.subscription).toMatchObject({ ownerId: STRANGER, level: "owner", botCount: 1 });
    await stranger.post("/redeem", { code, guildId: GUILD }).expect(409);
    expect((await stranger.get("/redeem/history")).body).toHaveLength(1);
    // Someone else's subscription isn't a place for it.
    const into = { code, subscriptionId: server.subscriptionId };
    await stranger.post("/redeem", into).expect(403);
    // A used code says where a subscription came from, so it stays.
    await owner.delete(`/licenses/${code}`).expect(409);
    expect((await owner.post(`/licenses/${code}/disable`)).body.status).toBe("disabled");
    expect((await owner.get(`/licenses/${code}/usage`)).body).toHaveLength(1);
  });

  test("guessing codes ends quickly", async () => {
    const guesser = await server.as(STRANGER);
    const answers = [];
    for (let index = 0; index < 20; index += 1) {
      answers.push((await guesser.post("/redeem/check", { code: `UMC-${index}-NO` })).status);
    }
    expect(answers.at(-1)).toBe(429);
  });
});

describe("tokens", () => {
  test("a token goes in and never comes out", async () => {
    const id = "300000000000000077";
    const added = await owner.post("/tokens", { tokens: `${secretOf(id)}\nwrong` }).expect(201);
    expect(added.body.added).toHaveLength(1);
    expect(added.body.refused).toMatchObject([{ position: 2 }]);
    const { body, text } = await owner.get("/tokens");
    expect(body.items.some((token: { clientId: string }) => token.clientId === id)).toBe(true);
    expect(text).not.toContain("bbbb");
    expect(text).not.toMatch(/secret|encrypted|fingerprint/i);
    expect((await owner.patch(`/tokens/${id}`, { enabled: false })).body.state).toBe("disabled");
    await owner.delete(`/tokens/${id}`).expect(204);
  });
});

describe("the system", () => {
  test("numbers, audit log and upkeep", async () => {
    expect((await owner.get("/system/stats")).body.subscriptions.total).toBeGreaterThan(0);
    const first = (await owner.get("/system/audit?limit=2")).body;
    expect(first.hasMore).toBe(true);
    const next = (await owner.get(`/system/audit?limit=2&before=${first.items[1].id}`)).body;
    expect(next.items[0].id).toBeLessThan(first.items[1].id);
    expect((await owner.get("/system/upkeep")).body.ok).toBe(true);
  });

  test("a backup can be downloaded, but no other file", async () => {
    const { name } = (await owner.post("/system/backups").expect(201)).body;
    const file = await owner.get(`/system/backups/${name}`).expect(200);
    expect(Number(file.headers["content-length"])).toBeGreaterThan(10_000);
    await owner.get(`/system/backups/${encodeURIComponent("../../.env")}`).expect(404);
  });

  test("settings are checked", async () => {
    await owner.patch("/system/settings", { accentColor: "red" }).expect(400);
    const saved = await owner.patch("/system/settings", { accentColor: "#123456" }).expect(200);
    expect(saved.body.accentColor).toBe("#123456");
    await owner.put("/system/log-channels/nothing", { channelId: null }).expect(400);
  });

  test("a reset needs the word", async () => {
    await owner.post("/system/reset", { scope: "notifications" }).expect(400);
    await owner.post("/system/reset", { scope: "notifications", confirm: "RESET" }).expect(200);
  });
});
