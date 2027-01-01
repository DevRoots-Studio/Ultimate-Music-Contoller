import { createHmac, randomUUID } from "node:crypto";
import { Core } from "@umc/core/Core.js";
import request from "supertest";
import { createApp } from "../src/app.js";
import { readConfig } from "../src/config.js";

export const OWNER = "100000000000000001";
export const CUSTOMER = "100000000000000002";
export const FRIEND = "100000000000000003";
export const STRANGER = "100000000000000004";
export const GUILD = "200000000000000001";
const botId = (number: number) => String(300000000000000000n + BigInt(number));
export const secretOf = (id: string) => `${"T".repeat(12)}${id}.${"a".repeat(6)}.${"b".repeat(30)}`;

/** Discord as far as the core asks it. */
const discord = {
  identify: async (secret: string) => {
    const id = /(\d{17,20})\./.exec(secret)?.[1];
    return id ? { ...(await discord.user(id)), intents: { messageContent: true } } : null;
  },
  user: async (id: string) => ({ id, name: `Name of ${id.slice(-2)}`, avatarUrl: null }),
  sendToUser: async () => ({ sent: true }),
  sendToChannel: async () => ({ sent: true }),
};

export async function startServer(environment: Record<string, string> = {}) {
  const core = await new Core({ discord: discord as never, database: ":memory:" }).open();
  core.settings.update({ ownerIds: [OWNER] });
  for (let number = 1; number <= 6; number += 1) await core.tokens.add(secretOf(botId(number)));
  const { subscription } = await core.subscriptions.create({
    ...{ ownerId: CUSTOMER, guildId: GUILD, duration: "30d", maxBots: 2, by: OWNER },
  });
  core.subscriptions.addAdmin(subscription.id, FRIEND, { by: CUSTOMER });

  const config = readConfig({ API_AUTH_MOCK_DISCORD: "true", ...environment });
  const app = await createApp(core, { ...config, dashboardFiles: "none" });
  const http = app.getHttpServer();

  /** A browser of someone who is signed in. */
  const signIn = async (id: string) => {
    const agent = request.agent(http);
    const login = await agent.get(`/api/v1/auth/login?as=${id}&page=/bots`).expect(303);
    const { pathname, search } = new URL(login.headers.location!);
    const done = await agent.get(pathname + search).expect(303);
    return { agent, done };
  };
  const as = async (id: string) => {
    const { agent } = await signIn(id);
    const send =
      (method: "get" | "post" | "patch" | "put" | "delete") => (url: string, body?: object) =>
        agent[method](`/api/v1${url}`).set("x-requested-with", "umc").send(body);
    return {
      agent,
      ...{ get: send("get"), post: send("post"), patch: send("patch") },
      ...{ put: send("put"), delete: send("delete") },
    };
  };

  /** A request with the signature of a program. */
  const signed = (
    { id, secret }: { id: string; secret: string },
    method: "get" | "post",
    url: string,
    {
      body,
      timestamp = Date.now(),
      nonce = randomUUID(),
    }: {
      body?: object;
      timestamp?: number;
      nonce?: string;
    } = {},
  ) => {
    const address = `/api/v1${url}`;
    const raw = body ? JSON.stringify(body) : "";
    const text = [
      ...[timestamp, nonce, method.toUpperCase(), address],
      Buffer.from(raw).toString("base64url"),
    ].join(".");
    const call = request(http)
      [method](address)
      .set("x-service-client-id", id)
      .set("x-service-timestamp", String(timestamp))
      .set("x-service-nonce", nonce)
      .set("x-service-signature", createHmac("sha256", secret).update(text).digest("hex"));
    return body ? call.set("content-type", "application/json").send(raw) : call;
  };

  const bots = core.bots.listBySubscription(subscription.id) as { botId: string }[];
  return {
    ...{ core, app, http, as, signIn, signed },
    subscriptionId: subscription.id as string,
    botId: bots[0]!.botId,
    freeId: botId(3),
    close: async () => {
      await app.close();
      await core.close();
    },
  };
}
