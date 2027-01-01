/** A core on an empty database in memory, with a Discord that only exists here. */
import { Core } from "../src/Core.js";

export const OWNER = "100000000000000001";
export const ALICE = "200000000000000001";
export const BOB = "200000000000000002";
export const GUILD = "300000000000000001";

export const botId = (number) => `9000000000000000${String(number).padStart(2, "0")}`;
/** Looks like a token but belongs to nobody. */
export const secretOf = (id) => `${"T".repeat(12)}${id}.${"a".repeat(6)}.${"b".repeat(30)}`;

export class FakeDiscord {
  constructor() {
    this.sent = [];
    this.refused = new Set();
    this.offline = false;
    this.withoutIntent = new Set();
  }

  async identify(secret) {
    if (this.offline) throw new Error("offline");
    const id = /(\d{17,20})\./.exec(secret)?.[1];
    if (!id || this.refused.has(id)) return null;
    return {
      id,
      name: `Bot ${id.slice(-2)}`,
      avatarUrl: null,
      applicationId: id,
      intents: { messageContent: !this.withoutIntent.has(id), members: false, presence: false },
    };
  }

  async user(id) {
    return { id, name: `User ${id.slice(-2)}`, avatarUrl: null };
  }

  async sendToUser(userId, payload) {
    this.sent.push({ userId, payload });
    return { sent: true };
  }

  async sendToChannel(channelId, payload) {
    this.sent.push({ channelId, payload });
    return { sent: true };
  }
}

/** Remembers what it was asked and follows the database as the real one does. */
export class FakeFleet {
  constructor(core) {
    this.core = core;
    this.running = new Set();
    this.calls = [];
    this.broken = new Set();
  }
  isRunning(id) {
    return this.running.has(id);
  }
  statusOf(id) {
    return this.running.has(id) ? { online: true, name: `Running ${id.slice(-2)}` } : null;
  }
  statistics() {
    return { online: this.running.size };
  }
  async start(id) {
    this.calls.push(["start", id]);
    if (this.broken.has(id)) throw new Error("no start");
    this.running.add(id);
  }
  async stop(id) {
    this.calls.push(["stop", id]);
    this.running.delete(id);
  }
  async stopAll() {
    this.running.clear();
  }
  async restart(id) {
    this.calls.push(["restart", id]);
  }
  async applySubscription(id) {
    const wanted = new Set(
      this.core.subscriptions.repository
        .listActiveBots()
        .filter((bot) => bot.subscriptionId === id)
        .map((bot) => bot.botId),
    );
    const failed = [];
    for (const bot of this.core.bots.listBySubscription(id)) {
      if (!wanted.has(bot.botId)) await this.stop(bot.botId);
      else if (!this.running.has(bot.botId)) {
        await this.start(bot.botId).catch((error) =>
          failed.push({ botId: bot.botId, message: error.message }),
        );
      }
    }
    return failed;
  }
  refreshSubscription() {}
  async applyProfile() {
    return [];
  }
  async shutdown() {}
}

export async function createCore({ tokens = 0 } = {}) {
  const core = new Core({ discord: new FakeDiscord(), database: ":memory:" });
  await core.open();
  core.fleet = new FakeFleet(core);
  core.settings.update({ ownerIds: [OWNER] });
  for (let number = 1; number <= tokens; number += 1) {
    await core.tokens.add(secretOf(botId(number)), { by: OWNER });
  }
  await settle();
  core.discord.sent.length = 0;
  return core;
}

/** Lets notifications that nobody waits for finish. */
export const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

/** All text of a message, for assertions. */
export function textOf(node) {
  if (Array.isArray(node)) return node.map(textOf).join("\n");
  if (!node || typeof node !== "object") return "";
  return [node.content, node.label, node.description, ...Object.values(node).map(textOf)]
    .filter((part) => typeof part === "string" && part)
    .join("\n");
}
