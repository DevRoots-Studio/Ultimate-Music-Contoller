import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { json } from "express";
import request from "supertest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";

type SessionPayload = {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  user: {
    discordUserId: string;
    role: string;
  };
};

function buildServiceSignaturePayload(
  method: string,
  url: string,
  body: unknown,
  timestamp: string,
  nonce: string,
) {
  const bodyText =
    body == null ? "" : Buffer.from(JSON.stringify(body)).toString("base64url");

  return [timestamp, nonce, method.toUpperCase(), url, bodyText].join(".");
}

function createServiceHeaders(
  method: string,
  url: string,
  body: unknown,
  clientId: string,
  secret: string,
) {
  const timestamp = Date.now().toString();
  const nonce = crypto.randomUUID();
  const signature = crypto
    .createHmac(
      "sha256",
      secret,
    )
    .update(buildServiceSignaturePayload(method, url, body, timestamp, nonce))
    .digest("hex");

  return {
    "x-service-client-id": clientId,
    "x-service-timestamp": timestamp,
    "x-service-nonce": nonce,
    "x-service-signature": signature,
  };
}

describe("Nest API backend", () => {
  let app: INestApplication;
  let api: request.SuperTest<request.Test>;
  let dbBasePath: string;
  let ownerSession: SessionPayload;
  let ownerSessionRefreshed: SessionPayload;
  let userTwoSession: SessionPayload;
  let userThreeSession: SessionPayload;
  let serviceSecret = "";
  let serviceSecretRotated = "";
  let createdLicenseCode = "";
  let subscriptionOneId = "";
  let subscriptionTwoId = "";

  beforeAll(async () => {
    const dbName = `api-e2e-${Date.now()}.db`;
    dbBasePath = path.resolve(
      process.cwd(),
      "database",
      "sqlite",
      dbName,
    );

    process.env.API_AUTH_MOCK_DISCORD = "true";
    process.env.API_DB_NAME = dbName;
    process.env.API_JWT_SECRET = "test-jwt-secret";
    process.env.API_OWNER_IDS = "owner-1";
    process.env.API_FRONTEND_URL = "http://localhost:4173";
    process.env.API_SERVICE_SECRET_CURRENT_VERSION = "v1";
    process.env.API_SERVICE_SECRET_KEY_V1 =
      "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    process.env.TOKEN_ENCRYPTION_CURRENT_VERSION = "v1";
    process.env.TOKEN_ENCRYPTION_KEY_V1 =
      "abcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcd";

    const { AppModule } = await import("./app.module.js");
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.use(
      json({
        verify: (req, _res, buffer) => {
          (req as { rawBody?: Buffer }).rawBody = Buffer.from(buffer);
        },
      }),
    );
    app.setGlobalPrefix("api/v1");
    await app.init();

    api = request(app.getHttpServer());
  });

  afterAll(async () => {
    await app.close();
    for (const suffix of ["", "-shm", "-wal"]) {
      await fs.rm(`${dbBasePath}${suffix}`, { force: true });
    }
  });

  it("covers auth, management, and system endpoints end-to-end", async () => {
    const ownerLogin = await api
      .get("/api/v1/auth/discord")
      .query({
        mock_discord_id: "owner-1",
        mock_username: "owner",
        mock_global_name: "Owner One",
      })
      .expect(200);
    ownerSession = ownerLogin.body;

    const userTwoLogin = await api
      .get("/api/v1/auth/discord/callback")
      .query({
        mock_discord_id: "user-2",
        mock_username: "user-two",
        mock_global_name: "User Two",
      })
      .expect(200);
    userTwoSession = userTwoLogin.body;

    const userThreeLogin = await api
      .get("/api/v1/auth/discord/callback")
      .query({
        mock_discord_id: "user-3",
        mock_username: "user-three",
        mock_global_name: "User Three",
      })
      .expect(200);
    userThreeSession = userThreeLogin.body;

    expect(ownerSession.user.role).toBe("owner");

    await api
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${ownerSession.accessToken}`)
      .expect(200);

    const refreshed = await api
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: ownerSession.refreshToken })
      .expect(201);
    ownerSessionRefreshed = refreshed.body;

    const ownerAuth = {
      Authorization: `Bearer ${ownerSessionRefreshed.accessToken}`,
    };

    const users = await api.get("/api/v1/users").set(ownerAuth).expect(200);
    expect(users.body).toHaveLength(3);

    await api
      .get(`/api/v1/users/${userTwoSession.user.discordUserId}`)
      .set(ownerAuth)
      .expect(200);

    await api
      .patch(`/api/v1/users/${userTwoSession.user.discordUserId}/role`)
      .set(ownerAuth)
      .send({ role: "admin" })
      .expect(200);

    const createdServiceAccount = await api
      .post("/api/v1/service-accounts")
      .set(ownerAuth)
      .send({
        id: "svc-admin",
        name: "Admin integration",
        role: "admin",
        permissions: ["system.audit.read", "system.settings.manage"],
      })
      .expect(201);
    serviceSecret = createdServiceAccount.body.secret;

    await api.get("/api/v1/service-accounts").set(ownerAuth).expect(200);
    await api
      .get("/api/v1/service-accounts/svc-admin")
      .set(ownerAuth)
      .expect(200);

    await api
      .patch("/api/v1/service-accounts/svc-admin")
      .set(ownerAuth)
      .send({
        name: "Admin integration updated",
        role: "admin",
        status: "active",
        permissions: ["system.audit.read", "system.settings.manage"],
      })
      .expect(200);

    await api
      .get("/api/v1/system/stats")
      .set(
        createServiceHeaders(
          "GET",
          "/api/v1/system/stats",
          undefined,
          "svc-admin",
          serviceSecret,
        ),
      )
      .expect(200);

    const rotatedServiceSecret = await api
      .post("/api/v1/service-accounts/svc-admin/rotate-secret")
      .set(ownerAuth)
      .expect(201);
    serviceSecretRotated = rotatedServiceSecret.body.secret;

    await api
      .get("/api/v1/settings")
      .set(
        createServiceHeaders(
          "GET",
          "/api/v1/settings",
          undefined,
          "svc-admin",
          serviceSecretRotated,
        ),
      )
      .expect(200);

    await api
      .put("/api/v1/settings/api.test.flag")
      .set(ownerAuth)
      .send({ value: { enabled: true, source: "e2e" } })
      .expect(200);
    await api.get("/api/v1/settings").set(ownerAuth).expect(200);
    await api.get("/api/v1/settings/api.test.flag").set(ownerAuth).expect(200);
    await api.delete("/api/v1/settings/api.test.flag").set(ownerAuth).expect(200);

    const tokenIds = [
      "bot-alpha",
      "bot-beta",
      "bot-gamma",
      "bot-delta",
    ];
    for (const tokenId of tokenIds) {
      await api
        .post("/api/v1/tokens")
        .set(ownerAuth)
        .send({
          clientId: tokenId,
          token: `${tokenId}-secret`,
          notes: `seed token ${tokenId}`,
        })
        .expect(201);
    }

    await api.get("/api/v1/tokens").set(ownerAuth).expect(200);
    await api.get("/api/v1/tokens/pool-health").set(ownerAuth).expect(200);
    await api.get("/api/v1/tokens/bot-alpha").set(ownerAuth).expect(200);

    await api
      .patch("/api/v1/tokens/bot-delta/secret")
      .set(ownerAuth)
      .send({ token: "bot-delta-secret-replaced" })
      .expect(200);

    await api
      .patch("/api/v1/tokens/bot-delta/state")
      .set(ownerAuth)
      .send({ state: "disabled" })
      .expect(200);

    const now = Date.now();
    const tomorrow = new Date(now + 24 * 60 * 60 * 1000).toISOString();
    const nextWeek = new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString();

    const createdSubscriptionOne = await api
      .post("/api/v1/subscriptions")
      .set(ownerAuth)
      .send({
        ownerUserId: ownerSession.user.discordUserId,
        guildId: "guild-1",
        maxBots: 2,
        startsAt: new Date(now).toISOString(),
        endsAt: nextWeek,
        prefix: "!",
      })
      .expect(201);
    subscriptionOneId = createdSubscriptionOne.body.id;

    const createdSubscriptionTwo = await api
      .post("/api/v1/subscriptions")
      .set(ownerAuth)
      .send({
        ownerUserId: ownerSession.user.discordUserId,
        guildId: "guild-2",
        maxBots: 3,
        startsAt: new Date(now).toISOString(),
        endsAt: nextWeek,
        prefix: "?",
      })
      .expect(201);
    subscriptionTwoId = createdSubscriptionTwo.body.id;

    await api.get("/api/v1/subscriptions").set(ownerAuth).expect(200);
    await api
      .get(`/api/v1/subscriptions/${subscriptionOneId}`)
      .set(ownerAuth)
      .expect(200);

    await api
      .post(`/api/v1/subscriptions/${subscriptionOneId}/admins`)
      .set(ownerAuth)
      .send({ userId: userThreeSession.user.discordUserId })
      .expect(201);

    await api
      .delete(
        `/api/v1/subscriptions/${subscriptionOneId}/admins/${userThreeSession.user.discordUserId}`,
      )
      .set(ownerAuth)
      .expect(200);

    await api
      .patch(`/api/v1/subscriptions/${subscriptionOneId}`)
      .set(ownerAuth)
      .send({
        prefix: "$",
        maxBots: 2,
        ownerUserId: userTwoSession.user.discordUserId,
      })
      .expect(200);

    await api
      .post("/api/v1/bots")
      .set(ownerAuth)
      .send({ subscriptionId: subscriptionOneId, quantity: 1 })
      .expect(201);
    await api
      .post("/api/v1/bots")
      .set(ownerAuth)
      .send({ subscriptionId: subscriptionTwoId, quantity: 1 })
      .expect(201);

    await api.get("/api/v1/bots").set(ownerAuth).expect(200);
    await api.get("/api/v1/bots/bot-alpha").set(ownerAuth).expect(200);

    await api.get("/api/v1/profiles/bot-alpha").set(ownerAuth).expect(200);
    await api
      .patch("/api/v1/profiles/bot-alpha")
      .set(ownerAuth)
      .send({
        name: "Alpha Bot",
        activity: "Serving tests",
        statusText: "online",
      })
      .expect(200);
    await api
      .post("/api/v1/profiles/bot-alpha/clear")
      .set(ownerAuth)
      .send({ fields: ["activity"] })
      .expect(201);

    await api.post("/api/v1/bots/bot-alpha/stop").set(ownerAuth).expect(201);
    await api.post("/api/v1/bots/bot-alpha/start").set(ownerAuth).expect(201);
    await api.post("/api/v1/bots/bot-alpha/restart").set(ownerAuth).expect(201);
    await api.post("/api/v1/bots/bot-alpha/force-stop").set(ownerAuth).expect(201);
    await api.post("/api/v1/bots/bot-alpha/start").set(ownerAuth).expect(201);

    await api
      .post("/api/v1/bots/bot-alpha/move")
      .set(ownerAuth)
      .send({ targetSubscriptionId: subscriptionTwoId })
      .expect(201);

    await api
      .post("/api/v1/tokens/bot-alpha/rotate")
      .set(ownerAuth)
      .send({ token: "bot-alpha-secret-rotated" })
      .expect(201);

    await api
      .post("/api/v1/tokens/bot-alpha/reassign")
      .set(ownerAuth)
      .send({ botId: "bot-beta" })
      .expect(201);

    await api
      .post("/api/v1/tokens/swap")
      .set(ownerAuth)
      .send({
        firstTokenSelector: "bot-alpha",
        secondTokenSelector: "bot-beta",
      })
      .expect(201);

    await api
      .post("/api/v1/bots/bot-beta/replace-identity")
      .set(ownerAuth)
      .send({ replacementBotId: "bot-zeta" })
      .expect(201);

    await api
      .post("/api/v1/bots/swap-identities")
      .set(ownerAuth)
      .send({ firstBotId: "bot-alpha", secondBotId: "bot-zeta" })
      .expect(201);

    await api
      .post("/api/v1/tokens/bot-gamma/revoke")
      .set(ownerAuth)
      .expect(201);

    await api.delete("/api/v1/tokens/bot-delta").set(ownerAuth).expect(200);

    await api
      .post(`/api/v1/subscriptions/${subscriptionTwoId}/extend`)
      .set(ownerAuth)
      .send({ duration: "1d" })
      .expect(201);
    await api
      .post(`/api/v1/subscriptions/${subscriptionTwoId}/reduce`)
      .set(ownerAuth)
      .send({ duration: "1h" })
      .expect(201);
    await api
      .post(`/api/v1/subscriptions/${subscriptionTwoId}/freeze`)
      .set(ownerAuth)
      .expect(201);
    await api
      .post(`/api/v1/subscriptions/${subscriptionTwoId}/unfreeze`)
      .set(ownerAuth)
      .expect(201);
    await api
      .post(`/api/v1/subscriptions/${subscriptionTwoId}/cancel`)
      .set(ownerAuth)
      .expect(201);
    await api
      .post(`/api/v1/subscriptions/${subscriptionTwoId}/restore`)
      .set(ownerAuth)
      .send({})
      .expect(201);

    await api.delete(`/api/v1/bots/bot-zeta`).set(ownerAuth).expect(200);
    await api.delete(`/api/v1/subscriptions/${subscriptionOneId}`).set(ownerAuth).expect(200);

    const createdLicense = await api
      .post("/api/v1/licenses")
      .set(ownerAuth)
      .send({
        duration: "7d",
        maxUses: 2,
        maxBots: 2,
        note: "e2e license",
        expiresAt: tomorrow,
      })
      .expect(201);
    createdLicenseCode = createdLicense.body.code;

    await api.get("/api/v1/licenses").set(ownerAuth).expect(200);
    await api.get(`/api/v1/licenses/${createdLicenseCode}`).set(ownerAuth).expect(200);
    await api
      .get(`/api/v1/licenses/${createdLicenseCode}/usage`)
      .set(ownerAuth)
      .expect(200);
    await api
      .post(`/api/v1/licenses/${createdLicenseCode}/disable`)
      .set(ownerAuth)
      .expect(201);
    await api
      .delete(`/api/v1/licenses/${createdLicenseCode}`)
      .set(ownerAuth)
      .expect(200);

    await api.get("/api/v1/system/stats").set(ownerAuth).expect(200);
    await api.get("/api/v1/system/validation").set(ownerAuth).expect(200);
    await api.get("/api/v1/system/audit?limit=50").set(ownerAuth).expect(200);
    await api
      .get("/api/v1/system/notifications?limit=50")
      .set(ownerAuth)
      .expect(200);
    await api
      .delete("/api/v1/system/notifications")
      .set(ownerAuth)
      .send({ type: null })
      .expect(200);
    await api
      .post("/api/v1/system/reset")
      .set(ownerAuth)
      .send({ scope: "notifications" })
      .expect(201);

    await api.delete("/api/v1/service-accounts/svc-admin").set(ownerAuth).expect(200);

    await api
      .post("/api/v1/auth/logout")
      .send({ refreshToken: ownerSessionRefreshed.refreshToken })
      .expect(201);
  });

  it("returns an html handoff page for browser discord auth callbacks", async () => {
    const response = await api
      .get("/api/v1/auth/discord/callback")
      .query({
        mock_discord_id: "browser-user",
        mock_username: "browser-user",
        mock_global_name: "Browser User",
        return_to: "http://localhost:4173/auth/complete",
      })
      .expect(200);

    expect(response.headers["content-type"]).toContain("text/html");
    expect(response.text).toContain("Session captured");
    expect(response.text).toContain("umc:auth:discord");
    expect(response.text).toContain("http://localhost:4173/auth/complete");
  });
});
