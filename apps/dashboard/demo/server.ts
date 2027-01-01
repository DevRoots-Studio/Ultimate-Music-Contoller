import type {
  Changed,
  CodeOffer,
  License,
  PlayerCommand,
  Profile,
  ServiceAccount,
  Settings,
} from "@umc/api/contract";
import { control, stateOf } from "./player";
import {
  ago,
  type DemoBot,
  type DemoSubscription,
  durationText,
  isRunning,
  nextId,
  shift,
  World,
} from "./world";

/** Refuses a request with the words that the real API would use. */
class Refusal extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}
const wrong = (field: string, message: string) => new Refusal(422, message, { [field]: message });
const missing = () => new Refusal(404, "That doesn't exist, or it isn't yours.");

interface Call {
  /** What stands in the address for the parts with a colon. */
  at: string[];
  query: URLSearchParams;
  // Forms send texts, numbers and switches. Each route reads the ones it knows.
  body: Record<string, unknown>;
}
type Route = [pattern: string, answer: (call: Call) => unknown];

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);

function needTime(value: unknown) {
  const duration = text(value);
  if (!duration || !durationText(duration)) {
    throw wrong("duration", "Write a time such as 12h, 7d, 1mo or 1y.");
  }
  return duration;
}

/** Answers every request of the dashboard from the invented world. */
export function routesOf(world: World, hear: (bot: DemoBot) => void): Route[] {
  const entryOf = (id?: string) => {
    const entry = world.subscriptions.find((one) => one.id === id);
    if (!entry) throw missing();
    return entry;
  };
  const botOf = (id?: string) => {
    const bot = world.bots.find((one) => one.id === id);
    if (!bot) throw missing();
    return bot;
  };
  const tokenOf = (id?: string) => {
    const token = world.tokens.find(({ clientId }) => clientId === id);
    if (!token) throw missing();
    return token;
  };
  const codeOf = (code: unknown) => {
    const wanted = text(code)?.toUpperCase();
    const license = world.licenses.find((one) => one.code === wanted);
    if (!license) {
      throw wrong(
        "code",
        "That code doesn't exist. In this example, take one from the page Codes.",
      );
    }
    return license;
  };
  const programOf = (id?: string) => {
    const program = world.programs.find((one) => one.id === decodeURIComponent(id ?? ""));
    if (!program) throw missing();
    return program;
  };
  const personOf = (id: string) => world.people.get(id) ?? { id, name: null, avatarUrl: null };
  const changed = (entry: DemoSubscription): Changed => ({
    subscription: world.details(entry),
    failed: [],
  });
  const logged = (entry: DemoSubscription, action: string, details = {}) => {
    world.log("high", action, { subscriptionId: entry.id, details });
    return changed(entry);
  };

  function power(bot: DemoBot, isOn: boolean) {
    bot.desiredState = isOn ? "running" : "stopped";
    bot.online = false;
    bot.player.current = null;
    if (!isOn) return;
    // Signing in to Discord takes a moment there too.
    setTimeout(() => {
      bot.online = bot.desiredState === "running";
      world.emit({ type: "bot", botId: bot.id });
    }, 900);
  }
  const powerOf = (action: string, isOn: boolean): Route[] => [
    [
      `POST /bots/:/${action}`,
      ({ at }) => {
        const bot = botOf(at[0]);
        power(bot, isOn);
        world.log("start_working", `Bot ${action === "stop" ? "stopped" : `${action}ed`}`, {
          botId: bot.id,
        });
        return { bot: world.bot(bot) };
      },
    ],
    [
      `POST /subscriptions/:/${action}`,
      ({ at }) => {
        const entry = entryOf(at[0]);
        for (const bot of world.botsOf(entry.id)) power(bot, isOn);
        return changed(entry);
      },
    ],
  ];
  /** The bots follow when a subscription begins or ends to run. */
  const follow = (entry: DemoSubscription) => {
    const isOn = isRunning(entry);
    for (const bot of world.botsOf(entry.id)) if (bot.online !== isOn) power(bot, isOn);
  };
  const fill = (entry: DemoSubscription, amount: number) => {
    if (world.stock().available < amount) {
      throw new Refusal(409, `Only ${world.stock().available} tokens are free. Add more first.`);
    }
    for (let number = 0; number < amount; number += 1) {
      const free = world.tokens.find(({ state }) => state === "available")!;
      const bot = world.addBot(entry, free.name ?? "Music bot");
      power(bot, true);
    }
  };

  return [
    ["GET /me", () => (world.isSignedIn ? { ...world.me, isSystemOwner: true } : signedOut())],
    ["POST /auth/logout", () => void (world.isSignedIn = false)],
    ["GET /me/sessions", () => world.sessions],
    [
      "DELETE /me/sessions/:",
      ({ at }) => void (world.sessions = world.sessions.filter(({ id }) => id !== at[0])),
    ],

    [
      "GET /subscriptions/mine",
      () =>
        world.subscriptions
          .filter(({ owner }) => owner.id === world.me.id)
          .map((entry) => world.subscription(entry)),
    ],
    [
      "GET /subscriptions",
      ({ query }) => {
        const words = (query.get("search") ?? "").toLowerCase();
        const status = query.get("status");
        const items = world.subscriptions.filter(
          (entry) =>
            (!status || entry.status === status) &&
            [entry.id, entry.serverName, entry.guildId, entry.owner.id, entry.owner.name].some(
              (value) => value?.toLowerCase().includes(words),
            ),
        );
        return { items: items.map((entry) => world.subscription(entry)), hasMore: false };
      },
    ],
    [
      "POST /subscriptions",
      ({ body }) => {
        const duration = needTime(body.duration);
        const bots = Number(body.bots);
        if (bots > world.stock().available) {
          throw wrong("bots", `Only ${world.stock().available} tokens are free.`);
        }
        const entry = world.subscribe(null, personOf(String(body.ownerId)), 0, bots);
        Object.assign(entry, { guildId: String(body.guildId), startsAt: ago(0) });
        entry.endsAt = shift(ago(0), duration);
        fill(entry, bots);
        return logged(entry, "Subscription created", { duration, maxBots: bots });
      },
    ],
    ["GET /subscriptions/:", ({ at }) => world.details(entryOf(at[0]))],
    [
      "PATCH /subscriptions/:",
      ({ at, body }) => {
        const entry = entryOf(at[0]);
        const prefix = text(body.prefix) ?? "";
        if (/[\s@#`<>*_~|\\]/.test(prefix)) {
          throw wrong("prefix", "A prefix has no spaces and none of @ # ` < > * _ ~ | \\.");
        }
        const from = entry.prefix;
        entry.prefix = prefix;
        return logged(entry, "Prefix changed", { from, to: prefix });
      },
    ],
    [
      "DELETE /subscriptions/:",
      ({ at }) => {
        const entry = entryOf(at[0]);
        for (const bot of world.botsOf(entry.id)) world.removeBot(bot);
        world.subscriptions = world.subscriptions.filter((one) => one !== entry);
        world.log("high", "Subscription deleted", { details: { server: entry.serverName } });
      },
    ],
    ...powerOf("start", true),
    ...powerOf("stop", false),
    ...powerOf("restart", true),
    [
      "POST /subscriptions/:/freeze",
      ({ at }) => {
        const entry = entryOf(at[0]);
        Object.assign(entry, { status: "frozen", freezeUsed: true, freezeStartedAt: ago(0) });
        follow(entry);
        return logged(entry, "Subscription frozen");
      },
    ],
    [
      "POST /subscriptions/:/unfreeze",
      ({ at }) => {
        const entry = entryOf(at[0]);
        const pause = Date.now() - Date.parse(entry.freezeStartedAt ?? ago(0));
        entry.endsAt = new Date(Date.parse(entry.endsAt) + pause).toISOString();
        Object.assign(entry, { status: "active", freezeStartedAt: null });
        follow(entry);
        return logged(entry, "Subscription unfrozen");
      },
    ],
    [
      "POST /subscriptions/:/transfer",
      ({ at, body }) => {
        const entry = entryOf(at[0]);
        entry.owner = personOf(String(body.userId));
        return logged(entry, "Subscription transferred");
      },
    ],
    [
      "POST /subscriptions/:/extend",
      ({ at, body }) => {
        const entry = entryOf(at[0]);
        const duration = needTime(body.duration);
        entry.endsAt = shift(entry.endsAt, duration);
        return logged(entry, "Subscription extended", { duration });
      },
    ],
    [
      "POST /subscriptions/:/reduce",
      ({ at, body }) => {
        const entry = entryOf(at[0]);
        const duration = needTime(body.duration);
        entry.endsAt = shift(entry.endsAt, duration, -1);
        if (entry.endsAt <= (entry.freezeStartedAt ?? ago(0))) {
          Object.assign(entry, { endsAt: ago(0), status: "expired" });
        }
        follow(entry);
        return logged(entry, "Subscription reduced", { duration });
      },
    ],
    [
      "POST /subscriptions/:/restore",
      ({ at, body }) => {
        const entry = entryOf(at[0]);
        const isOver = entry.endsAt <= ago(0);
        if (isOver || text(body.duration)) {
          const duration = needTime(body.duration);
          entry.endsAt = shift(isOver ? ago(0) : entry.endsAt, duration);
        }
        entry.status = "active";
        follow(entry);
        return logged(entry, "Subscription restored");
      },
    ],
    [
      "POST /subscriptions/:/cancel",
      ({ at }) => {
        const entry = entryOf(at[0]);
        entry.status = "cancelled";
        follow(entry);
        return logged(entry, "Subscription cancelled");
      },
    ],
    [
      "POST /subscriptions/:/bots",
      ({ at, body }) => {
        const entry = entryOf(at[0]);
        const amount = Number(body.amount);
        if (world.botsOf(entry.id).length + amount > entry.maxBots) {
          throw wrong("amount", "This subscription has no room for so many.");
        }
        fill(entry, amount);
        return logged(entry, "Bots added", { amount });
      },
    ],
    [
      "POST /subscriptions/:/limit",
      ({ at, body }) => {
        const entry = entryOf(at[0]);
        const used = world.botsOf(entry.id).length;
        const maxBots = Number(body.amount);
        if (maxBots < used) {
          throw wrong("amount", `It has ${used} bots. Remove some before lowering the limit.`);
        }
        entry.maxBots = maxBots;
        return logged(entry, "Bot limit changed", { to: maxBots });
      },
    ],
    [
      "POST /subscriptions/:/admins",
      ({ at, body }) => {
        const entry = entryOf(at[0]);
        const admin = personOf(String(body.userId));
        if ([entry.owner, ...entry.admins].some(({ id }) => id === admin.id)) {
          throw wrong("userId", "This person has these rights already.");
        }
        entry.admins.push(admin);
        return logged(entry, "Admin added");
      },
    ],
    [
      "DELETE /subscriptions/:/admins/:",
      ({ at }) => {
        const entry = entryOf(at[0]);
        entry.admins = entry.admins.filter(({ id }) => id !== at[1]);
        logged(entry, "Admin removed");
      },
    ],

    ["GET /bots/:", ({ at }) => world.bot(botOf(at[0]))],
    [
      "DELETE /bots/:",
      ({ at }) => {
        const bot = botOf(at[0]);
        world.removeBot(bot);
        world.log("high", "Bot removed", { details: { name: bot.name } });
      },
    ],
    ["GET /bots/:/player", ({ at }) => ({ player: playerOf(botOf(at[0])) })],
    [
      "POST /bots/:/player",
      ({ at, body }) => {
        const bot = botOf(at[0]);
        control(bot.player, body as unknown as PlayerCommand);
        hear(bot);
        return { player: playerOf(bot) };
      },
    ],
    [
      "PATCH /bots/:/profile",
      ({ at, body }) => {
        const bot = botOf(at[0]);
        Object.assign(bot.profile, body);
        bot.name = bot.profile.name ?? bot.name;
        const token = world.tokens.find(({ botId }) => botId === bot.id);
        if (token) token.name = bot.name;
        world.log("profiles", "Profile changed", {
          botId: bot.id,
          details: { fields: Object.keys(body) },
        });
        return { bot: world.bot(bot), warnings: [] };
      },
    ],
    [
      "POST /bots/:/profile/copy",
      ({ at, body }) => {
        const bot = botOf(at[0]);
        const others = world.botsOf(bot.subscriptionId).filter((one) => one !== bot);
        const fields = body.fields as (keyof Profile)[];
        for (const other of others) {
          for (const field of fields) other.profile[field] = bot.profile[field];
          other.name = other.profile.name ?? other.name;
        }
        return { updated: others.length, warnings: [] };
      },
    ],
    [
      "POST /bots/:/move",
      ({ at, body }) => {
        const bot = botOf(at[0]);
        const target = world.subscriptions.find(({ id }) => id === text(body.subscriptionId));
        if (!target) throw wrong("subscriptionId", "There is no subscription with this ID.");
        if (world.botsOf(target.id).length >= target.maxBots) {
          throw wrong("subscriptionId", "That subscription has no free place.");
        }
        Object.assign(bot, { subscriptionId: target.id, slot: world.botsOf(target.id).length + 1 });
        bot.player.current = null;
        return { bot: world.bot(bot), failed: [] };
      },
    ],
    [
      "PUT /bots/:/account",
      ({ at, body }) => {
        const bot = botOf(at[0]);
        const next = tokenOf(String(body.clientId));
        const before = world.tokens.find(({ botId }) => botId === bot.id);
        if (before)
          Object.assign(before, { state: "available", botId: null, subscriptionId: null });
        bot.id = next.clientId;
        bot.isInServer = false;
        const { subscriptionId } = bot;
        Object.assign(next, { state: "assigned", botId: bot.id, name: bot.name, subscriptionId });
        return { bot: world.bot(bot), failed: [] };
      },
    ],

    ["POST /redeem/check", ({ body }) => offerOf(codeOf(body.code))],
    [
      "POST /redeem",
      ({ body }) => {
        const license = codeOf(body.code);
        offerOf(license);
        let entry: DemoSubscription;
        if (body.subscriptionId) {
          entry = entryOf(String(body.subscriptionId));
          entry.endsAt = shift(entry.endsAt, license.duration);
        } else {
          const bots = license.maxBotsPerUse;
          if (bots > world.stock().available) {
            throw new Refusal(409, "No free bots are left. Add tokens on the page Tokens.");
          }
          entry = world.subscribe(null, world.me, 0, bots);
          entry.guildId = String(body.guildId);
          entry.endsAt = shift(ago(0), license.duration);
          fill(entry, bots);
        }
        license.usedCount += 1;
        if (license.usedCount >= license.maxUses) license.status = "used";
        const { code, durationText } = license;
        const use = { subscriptionId: entry.id, createdAt: ago(0) };
        world.redeemed.unshift({ ...use, code, durationText });
        const uses = world.uses.get(code) ?? [];
        const { id } = world.me;
        uses.push({
          ...use,
          id: uses.length + 1,
          redeemedBy: id,
          beneficiaryId: id,
          operation: "create",
        });
        world.uses.set(code, uses);
        world.log("redeems", "Licence redeemed", { subscriptionId: entry.id, licenseCode: code });
        return changed(entry);
      },
    ],
    ["GET /redeem/history", () => world.redeemed],

    ["GET /licenses", () => world.licenses],
    [
      "POST /licenses",
      ({ body }) => {
        const duration = needTime(body.duration);
        const validFor = text(body.validFor);
        if (validFor && !durationText(validFor)) {
          throw wrong("validFor", "Write a time such as 12h, 7d, 1mo or 1y.");
        }
        const license = world.addCode({
          duration,
          bots: Number(body.bots),
          uses: Number(body.uses),
          note: text(body.note),
        });
        if (validFor) license.expiresAt = shift(ago(0), validFor);
        world.log("code_generates", "Licence created", { licenseCode: license.code });
        return license;
      },
    ],
    [
      "POST /licenses/:/disable",
      ({ at }) => {
        const license = codeOf(at[0]);
        license.status = "disabled";
        world.log("code_generates", "Licence disabled", { licenseCode: license.code });
        return license;
      },
    ],
    [
      "DELETE /licenses/:",
      ({ at }) => {
        const license = codeOf(at[0]);
        world.licenses = world.licenses.filter((one) => one !== license);
        world.log("code_generates", "Licence deleted", { licenseCode: license.code });
      },
    ],
    ["GET /licenses/:/usage", ({ at }) => world.uses.get(at[0]!) ?? []],

    ["GET /tokens", () => ({ stock: world.stock(), items: world.tokens })],
    [
      "POST /tokens",
      ({ body }) => {
        // Nothing of what was written is read or kept, in case it is a real token.
        const lines = String(body.tokens).split("\n").filter(text).slice(0, 20);
        const first = world.tokens.length + 1;
        const added = lines.map((_, index) => ({
          name: world.addToken(`Spare ${first + index}`).name,
        }));
        world.log("tokens", "Tokens added", { details: { amount: added.length } });
        return { added, refused: [] };
      },
    ],
    [
      "POST /tokens/check",
      () => {
        for (const token of world.tokens) token.lastValidatedAt = ago(0);
        return { checked: world.tokens.length, broken: world.stock().invalid };
      },
    ],
    [
      "PUT /tokens/:/secret",
      ({ at }) => {
        const token = tokenOf(at[0]);
        token.lastValidationError = null;
        if (token.state === "broken") token.state = "available";
        return token;
      },
    ],
    [
      "PATCH /tokens/:",
      ({ at, body }) =>
        Object.assign(tokenOf(at[0]), { state: body.enabled ? "available" : "disabled" }),
    ],
    [
      "DELETE /tokens/:",
      ({ at }) => {
        const token = tokenOf(at[0]);
        world.tokens = world.tokens.filter((one) => one !== token);
        world.log("tokens", "Token deleted", { details: { name: token.name } });
      },
    ],

    ["GET /system/stats", () => world.stats()],
    [
      "GET /system/audit",
      ({ query }) => {
        const before = Number(query.get("before")) || Infinity;
        const category = query.get("category");
        const limit = Number(query.get("limit"));
        const items = world.audit.filter(
          (entry) => entry.id < before && (!category || entry.category === category),
        );
        return { items: items.slice(0, limit), hasMore: items.length > limit };
      },
    ],
    ["GET /system/users", () => world.users],
    [
      "PATCH /system/users/:",
      ({ at, body }) => {
        const user = world.users.find(({ id }) => id === at[0]);
        if (!user) throw missing();
        return Object.assign(user, body);
      },
    ],
    ["GET /system/people/:", ({ at }) => personOf(at[0]!)],
    ["GET /system/settings", () => world.settings],
    [
      "PATCH /system/settings",
      ({ body }) => {
        world.log("high", "Settings changed", { details: { changed: Object.keys(body) } });
        return Object.assign(world.settings, body as Partial<Settings>);
      },
    ],
    ["GET /system/log-channels", () => world.logChannels],
    [
      "PUT /system/log-channels/:",
      ({ at, body }) => {
        const channel = world.logChannels.find(({ category }) => category === at[0]);
        if (!channel) throw missing();
        const channelId = text(body.channelId);
        return Object.assign(channel, { channelId, enabled: channelId !== null });
      },
    ],
    ["GET /system/programs", () => world.programs],
    [
      "POST /system/programs",
      ({ body }) => {
        const { id, name, scopes } = body as unknown as ServiceAccount;
        if (world.programs.some((one) => one.id === id)) {
          throw wrong("id", "Another program has this ID.");
        }
        if (scopes.length === 0) throw wrong("scopes", "Choose at least one right.");
        const account: ServiceAccount = {
          ...{ id, name, scopes, disabled: false },
          createdAt: ago(0),
          lastUsedAt: null,
        };
        world.programs.push(account);
        return { account, secret: newSecret() };
      },
    ],
    [
      "POST /system/programs/:/secret",
      ({ at }) => ({ account: programOf(at[0]), secret: newSecret() }),
    ],
    ["PATCH /system/programs/:", ({ at, body }) => Object.assign(programOf(at[0]), body)],
    [
      "DELETE /system/programs/:",
      ({ at }) => {
        const program = programOf(at[0]);
        world.programs = world.programs.filter((one) => one !== program);
      },
    ],
    ["GET /system/upkeep", () => world.upkeep],
    ["POST /system/repair", () => ({ repaired: 0 })],
    ["POST /system/backups", () => world.backUp()],
    [
      "POST /system/reset",
      ({ body }) => {
        const backup = world.backUp().name;
        const isAll = body.scope === "all";
        if (isAll || body.scope === "audit") world.audit = [];
        if (isAll || body.scope === "licenses") world.licenses = [];
        if (isAll || body.scope === "subscriptions" || body.scope === "tokens") {
          for (const bot of [...world.bots]) world.removeBot(bot);
          if (body.scope !== "tokens") world.subscriptions = [];
        }
        if (isAll || body.scope === "tokens") world.tokens = [];
        world.log("high", "System reset", { details: { scope: body.scope } });
        return { backup };
      },
    ],
  ];

  function playerOf(bot: DemoBot) {
    const channels = entryOf(bot.subscriptionId).channels;
    return bot.online ? stateOf(bot.player, channels, world.listenersOf(bot)) : null;
  }
}

function signedOut(): never {
  throw new Refusal(401, "Sign in first.");
}

function offerOf({ code, status, durationText, maxBotsPerUse }: License): CodeOffer {
  if (status === "used") throw wrong("code", "This code has been used up.");
  if (status === "disabled") throw wrong("code", "This code was switched off.");
  return { code, durationText, bots: maxBotsPerUse };
}

const newSecret = () => `example-${nextId()}-${nextId()}`;

/** The route for an address, with the parts that stand for its colons. */
export function findRoute(routes: Route[], method: string, path: string) {
  const parts = `${method} ${path}`.split("/");
  for (const [pattern, answer] of routes) {
    const wanted = pattern.split("/");
    const fits =
      wanted.length === parts.length &&
      wanted.every((part, index) => part === ":" || part === parts[index]);
    if (fits) return { answer, at: parts.filter((_, index) => wanted[index] === ":") };
  }
  return null;
}

/** Stands in for the network: the same answers and errors, a moment later. */
export function pretendServer(routes: Route[], afterwards: () => void): typeof fetch {
  return async (input, init) => {
    const url = new URL(String(input), "http://example");
    const path = url.pathname.replace(/^.*\/api\/v1/, "");
    await new Promise((done) => setTimeout(done, 40));
    const route = findRoute(routes, init?.method ?? "GET", path);
    try {
      if (!route) throw new Refusal(404, "This isn't part of the example.");
      const body = init?.body ? (JSON.parse(String(init.body)) as Call["body"]) : {};
      const answer = route.answer({ at: route.at, query: url.searchParams, body });
      afterwards();
      return answer === undefined ? new Response(null, { status: 204 }) : Response.json(answer);
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      const { status, message, fields } = error;
      return Response.json({ error: { code: "refused", message, fields } }, { status });
    }
  };
}
