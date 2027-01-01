import type {
  AuditEntry,
  Bot,
  License,
  LicenseUse,
  LiveEvent,
  LogChannel,
  Person,
  PlayerState,
  RedeemedCode,
  ServiceAccount,
  Session,
  Settings,
  Stats,
  Subscription,
  SubscriptionDetails,
  Token,
  Upkeep,
  User,
} from "@umc/api/contract";
import { CATALOG, type DemoSong, face } from "./catalog";

const DAY = 86_400_000;
const HOUR = 3_600_000;

let counter = 0;
/** Looks like an ID of Discord, but none of them belongs to anyone. */
export const nextId = () => String(900_000_000_000_000_000n + BigInt((counter += 1)));
export const ago = (time: number) => new Date(Date.now() - time).toISOString();
export const ahead = (time: number) => ago(-time);
const pick = (...numbers: number[]) => numbers.map((index) => CATALOG[index]!);

export interface Player {
  queue: DemoSong[];
  current: DemoSong | null;
  past: DemoSong[];
  /** Where the song was at the time `since`. Both stay as they are while it's paused. */
  position: number;
  since: number;
  isPaused: boolean;
  volume: number;
  loop: PlayerState["loop"];
  filter: string;
  autoplay: boolean;
  channelId: string | null;
}

export interface DemoBot extends Pick<
  Bot,
  "id" | "subscriptionId" | "slot" | "name" | "desiredState" | "online" | "isInServer" | "profile"
> {
  face: string;
  player: Player;
}

interface Channel {
  id: string;
  name: string;
  people: number;
}

export interface DemoSubscription extends Omit<
  Subscription,
  "isRunning" | "botCount" | "level" | "ownerId"
> {
  owner: Person;
  admins: Person[];
  channels: Channel[];
}

const person = (name: string): Person => ({ id: nextId(), name, avatarUrl: null });

function newPlayer(channelId: string | null = null, ...[current, ...queue]: DemoSong[]): Player {
  return {
    queue,
    current: current ?? null,
    past: [],
    position: 0,
    since: Date.now(),
    isPaused: false,
    volume: 80,
    loop: "off",
    filter: "off",
    autoplay: false,
    channelId,
  };
}

/** Everything that the example knows. It lives in the memory of this page and nowhere else. */
export class World {
  readonly me = person("Nora");
  readonly people = new Map<string, Person>([[this.me.id, this.me]]);
  subscriptions: DemoSubscription[] = [];
  bots: DemoBot[] = [];
  tokens: Token[] = [];
  licenses: License[] = [];
  uses = new Map<string, LicenseUse[]>();
  redeemed: RedeemedCode[] = [];
  audit: AuditEntry[] = [];
  users: User[] = [];
  sessions: Session[] = [];
  programs: ServiceAccount[] = [];
  upkeep: Upkeep = { ok: true, issues: [], backups: [] };
  settings: Settings = {
    ownerIds: [],
    fixedOwnerIds: [this.me.id],
    ramadanMode: false,
    contentGuardReady: true,
    newComponents: true,
    defaultLocale: "en",
    accentColor: null,
  };
  logChannels: LogChannel[];
  isSignedIn = true;
  readonly listeners = new Set<(event: LiveEvent) => void>();

  constructor() {
    const [sam, yusuf, mira, tarek, lina] = ["Sam", "Yusuf", "Mira", "Tarek", "Lina"].map((name) =>
      this.#add(person(name)),
    ) as [Person, Person, Person, Person, Person];

    const home = this.subscribe("Blue Hour", this.me, 164, 5);
    home.admins.push(sam);
    home.channels = this.#channels(["Lounge", 3], ["Gaming", 2], ["Study", 1], ["Movies", 0]);
    const [lounge, gaming, study] = home.channels.map(({ id }) => id);
    const echo = this.addBot(home, "Echo", newPlayer(lounge, ...pick(0, 3, 6, 9)));
    echo.player.position = 74;
    const juniper = this.addBot(home, "Juniper", newPlayer(gaming, ...pick(1, 4, 7)));
    Object.assign(juniper.player, { position: 168, filter: "bass", loop: "queue" });
    const marlow = this.addBot(home, "Marlow", newPlayer(study, ...pick(2, 8, 5)));
    Object.assign(marlow.player, { position: 31, volume: 45, autoplay: true });
    marlow.profile.permChannelId = study!;
    this.addBot(home, "Wren");

    const owls = this.subscribe("Night Owls", yusuf, 82, 2);
    owls.channels = this.#channels(["Late show", 6], ["Quiet room", 1]);
    const radio = this.addBot(owls, "Owl Radio", newPlayer(owls.channels[0]!.id, ...pick(4, 1, 7)));
    radio.player.position = 52;
    this.addBot(owls, "Moth", newPlayer(owls.channels[1]!.id, ...pick(8, 2))).player.position = 205;

    const hall = this.subscribe("Study Hall", mira, 3.6, 1);
    hall.channels = this.#channels(["Library", 4]);
    this.addBot(hall, "Margin", newPlayer(hall.channels[0]!.id, ...pick(5, 2, 8))).player.position =
      140;

    const rally = this.subscribe("Rally Club", tarek, 27, 2);
    Object.assign(rally, { status: "frozen", freezeUsed: true, freezeStartedAt: ago(5 * DAY) });
    const kitchen = this.subscribe("Kitchen Radio", lina, 12, 1);
    kitchen.status = "cancelled";
    for (const [entry, name] of [
      [rally, "Co-driver"],
      [rally, "Pace Notes"],
      [kitchen, "Ladle"],
    ] as const) {
      Object.assign(this.addBot(entry, name), { online: false, desiredState: "stopped" });
    }

    for (const name of ["Spare 1", "Spare 2", "Spare 3", "Spare 4"]) this.addToken(name);
    Object.assign(this.tokens.at(-1)!, {
      state: "broken",
      lastValidationError: "Discord refuses this token. It was probably reset.",
    });

    this.#fillCodes(mira, tarek);
    this.users = [this.me, yusuf, sam, mira, tarek].map((entry, index) => ({
      ...entry,
      name: entry.name!,
      isSystemOwner: index === 0,
      disabled: false,
      subscriptions: this.subscriptions.filter(({ owner }) => owner === entry).length,
      sessions: 1,
      lastLoginAt: ago([0.1, 7, 30, 52, 190][index]! * HOUR),
    }));
    this.sessions = [
      {
        id: "here",
        userAgent: navigator.userAgent,
        createdAt: ago(9 * DAY),
        lastUsedAt: ago(0),
        isCurrent: true,
      },
      {
        id: "phone",
        userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Version/19.0 Safari/604",
        createdAt: ago(20 * DAY),
        lastUsedAt: ago(26 * HOUR),
        isCurrent: false,
      },
    ];
    this.programs = [
      {
        id: "shop",
        name: "Shop",
        scopes: ["read", "licenses"],
        disabled: false,
        createdAt: ago(40 * DAY),
        lastUsedAt: ago(3 * HOUR),
      },
    ];
    for (const day of [0, 1, 2, 3]) this.backUp(ago(day * DAY + 4 * HOUR));
    this.logChannels = Object.entries({
      high: "Important changes",
      low: "Routine changes",
      tokens: "Token stock",
      redeems: "Redeemed licences",
      code_generates: "Created licences",
      start_working: "Bots starting and stopping",
      profiles: "Bot profiles",
    }).map(([category, label], index) => ({
      category,
      label,
      channelId: index < 2 ? nextId() : null,
      enabled: index < 2,
    }));

    const past: [number, string, string, Partial<AuditEntry>][] = [
      [60, "high", "Subscription frozen", { userId: tarek.id, subscriptionId: rally.id }],
      [
        31,
        "tokens",
        "Token refused by Discord",
        { status: "failed", details: { name: "Spare 4" } },
      ],
      [26, "high", "Admin added", { userId: this.me.id, subscriptionId: home.id }],
      [9, "redeems", "Licence redeemed", { userId: mira.id, subscriptionId: hall.id }],
      [3, "profiles", "Profile changed", { userId: sam.id, details: { fields: ["activity"] } }],
      [0.4, "start_working", "Bot restarted", { userId: sam.id, botId: echo.id }],
    ];
    for (const [hours, category, action, rest] of past) {
      this.log(category, action, { userId: null, ...rest });
      this.audit[0]!.createdAt = ago(hours * HOUR);
    }
  }

  #add(entry: Person) {
    this.people.set(entry.id, entry);
    return entry;
  }

  #channels(...list: [string, number][]): Channel[] {
    return list.map(([name, people]) => ({ id: nextId(), name, people }));
  }

  #fillCodes(mira: Person, tarek: Person) {
    const month = this.addCode({ duration: "1mo", bots: 2, uses: 1, note: "For Lina" });
    month.createdAt = ago(2 * DAY);
    const trial = this.addCode({ duration: "7d", bots: 1, uses: 50, note: "Trial week" });
    Object.assign(trial, { createdAt: ago(16 * DAY), usedCount: 2, expiresAt: ahead(44 * DAY) });
    this.uses.set(
      trial.code,
      [mira, tarek].map(({ id }, index) => ({
        id: index + 1,
        redeemedBy: id,
        beneficiaryId: id,
        subscriptionId: this.subscriptions[index + 2]!.id,
        operation: "create",
        createdAt: ago((index * 4 + 3) * DAY),
      })),
    );
  }

  subscribe(serverName: string | null, owner: Person, days: number, maxBots: number) {
    const entry: DemoSubscription = {
      id: `sub-${nextId().slice(-4)}`,
      guildId: nextId(),
      serverName,
      status: "active",
      maxBots,
      prefix: "!",
      startsAt: ago(30 * DAY),
      endsAt: ahead(days * DAY + HOUR),
      freezeUsed: false,
      freezeStartedAt: null,
      createdAt: ago(30 * DAY),
      owner,
      admins: [],
      channels: this.#channels(["General", 2], ["Music", 0]),
    };
    this.subscriptions.push(entry);
    return entry;
  }

  /** A new bot takes the first free token, like in the real system. */
  addBot(entry: DemoSubscription, name: string, player = newPlayer()) {
    const token = this.tokens.find(({ state }) => state === "available") ?? this.addToken(name);
    const bot: DemoBot = {
      id: token.clientId,
      subscriptionId: entry.id,
      slot: this.botsOf(entry.id).length + 1,
      name,
      desiredState: "running",
      online: true,
      isInServer: true,
      face: face(this.bots.length),
      profile: {
        name,
        avatarUrl: null,
        bannerUrl: null,
        statusText: "ONLINE",
        activityType: "LISTENING",
        activity: null,
        permChannelId: null,
        controlPanelImageUrl: null,
      },
      player,
    };
    Object.assign(token, { name, state: "assigned", botId: bot.id, subscriptionId: entry.id });
    this.bots.push(bot);
    return bot;
  }

  removeBot(bot: DemoBot) {
    this.bots = this.bots.filter((entry) => entry !== bot);
    const token = this.tokens.find(({ botId }) => botId === bot.id);
    if (token) Object.assign(token, { state: "available", botId: null, subscriptionId: null });
  }

  addToken(name: string) {
    const token: Token = {
      clientId: nextId(),
      name,
      avatarUrl: null,
      state: "available",
      botId: null,
      subscriptionId: null,
      notes: null,
      addedAt: ago(0),
      lastValidatedAt: ago(5 * HOUR),
      lastValidationError: null,
    };
    this.tokens.push(token);
    return token;
  }

  addCode(wish: { duration: string; bots: number; uses: number; note: string | null }) {
    const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const part = () =>
      Array.from({ length: 4 }, () => letters[Math.floor(Math.random() * 32)]).join("");
    const license: License = {
      code: `UMC-${part()}-${part()}-${part()}`,
      duration: wish.duration,
      durationText: durationText(wish.duration),
      maxUses: wish.uses,
      maxBotsPerUse: wish.bots,
      usedCount: 0,
      note: wish.note,
      status: "active",
      createdAt: ago(0),
      createdBy: this.me.id,
      expiresAt: null,
    };
    this.licenses.unshift(license);
    return license;
  }

  backUp(createdAt = ago(0)) {
    const name = `main-${createdAt.slice(0, 19).replaceAll(":", "-")}.db`;
    const backup = { name, size: 1_480_000 + this.audit.length * 4_096, createdAt };
    this.upkeep.backups.push(backup);
    this.upkeep.backups.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return backup;
  }

  log(category: string, action: string, rest: Partial<AuditEntry> = {}) {
    this.audit.unshift({
      id: (this.audit[0]?.id ?? 0) + 1,
      createdAt: ago(0),
      category,
      action,
      status: "success",
      userId: this.me.id,
      botId: null,
      subscriptionId: null,
      licenseCode: null,
      details: {},
      ...rest,
    });
  }

  emit(event: LiveEvent) {
    for (const listener of this.listeners) listener(event);
  }

  botsOf(id: string) {
    return this.bots.filter(({ subscriptionId }) => subscriptionId === id);
  }

  /** What the contract calls a bot. */
  bot(bot: DemoBot): Bot {
    const entry = this.subscriptions.find(({ id }) => id === bot.subscriptionId)!;
    const { player } = bot;
    const isHere = bot.online && bot.isInServer;
    const { current } = player;
    return {
      ...{ id: bot.id, subscriptionId: bot.subscriptionId, slot: bot.slot, name: bot.name },
      ...{ desiredState: bot.desiredState, online: bot.online, isInServer: bot.isInServer },
      guildId: entry.guildId,
      avatarUrl: bot.profile.avatarUrl ?? bot.face,
      inviteUrl: `https://discord.com/oauth2/authorize?client_id=${bot.id}`,
      serverName: entry.serverName,
      ping: bot.online ? 38 + bot.slot * 3 : null,
      readsChat: bot.online ? true : null,
      listeners: isHere ? this.listenersOf(bot) : 0,
      queued: player.queue.length,
      playing:
        isHere && current
          ? {
              title: current.title,
              artist: current.artist,
              thumbnail: current.thumbnail,
              paused: player.isPaused,
            }
          : null,
      error: null,
      profile: { ...bot.profile },
    };
  }

  listenersOf({ subscriptionId, player }: DemoBot) {
    const entry = this.subscriptions.find(({ id }) => id === subscriptionId);
    return entry?.channels.find(({ id }) => id === player.channelId)?.people ?? 0;
  }

  subscription(entry: DemoSubscription): Subscription {
    const { owner, admins: _admins, channels: _channels, ...rest } = entry;
    return {
      ...rest,
      ownerId: owner.id,
      isRunning: isRunning(entry),
      botCount: this.botsOf(entry.id).length,
      level: "system",
    };
  }

  details(entry: DemoSubscription): SubscriptionDetails {
    return {
      ...this.subscription(entry),
      owner: entry.owner,
      admins: [...entry.admins],
      bots: this.botsOf(entry.id).map((bot) => this.bot(bot)),
    };
  }

  stock() {
    const amount = (...states: Token["state"][]) =>
      this.tokens.filter(({ state }) => states.includes(state)).length;
    return {
      total: this.tokens.length,
      available: amount("available"),
      assigned: amount("assigned"),
      invalid: amount("broken", "revoked"),
    };
  }

  stats(): Stats {
    const amount = (status: string) =>
      this.subscriptions.filter((entry) => entry.status === status).length;
    const week = ahead(7 * DAY);
    const online = this.bots.filter((bot) => bot.online);
    const playing = online.filter(({ player }) => player.current && !player.isPaused);
    return {
      subscriptions: {
        total: this.subscriptions.length,
        active: amount("active"),
        expired: amount("expired"),
        frozen: amount("frozen"),
        cancelled: amount("cancelled"),
        expiring: this.subscriptions.filter((entry) => isRunning(entry) && entry.endsAt < week)
          .length,
      },
      bots: {
        total: this.bots.length,
        online: online.length,
        playing: playing.length,
        listeners: playing.reduce((sum, bot) => sum + this.listenersOf(bot), 0),
        problems: 0,
      },
      tokens: this.stock(),
      licenses: {
        total: this.licenses.length,
        active: this.licenses.filter(({ status }) => status === "active").length,
      },
      topTracks: CATALOG.slice(0, 5).map(({ url, title }, index) => ({
        url,
        title,
        plays: [41, 36, 28, 19, 12][index]!,
      })),
      playsPerDay: [13, 19, 24, 21, 36, 41, 22, 18, 27, 32, 29, 51, 48, 34].map((plays, index) => ({
        day: ago((13 - index) * DAY).slice(0, 10),
        plays,
      })),
      process: { uptimeSeconds: 11 * 86_400, memoryBytes: 214 * 1024 * 1024, node: "v24.22.1" },
    };
  }
}

export const isRunning = ({ status, endsAt }: Pick<Subscription, "status" | "endsAt">) =>
  status === "active" && endsAt > ago(0);

const UNITS = { m: "minute", h: "hour", d: "day", w: "week", mo: "month", y: "year" };

function readDuration(text: string | null) {
  const match = /^(\d{1,5})(mo|m|h|d|w|y)$/i.exec(text?.trim() ?? "");
  const value = Number(match?.[1]);
  return match && value > 0 ? { value, unit: match[2]!.toLowerCase() as keyof typeof UNITS } : null;
}

/** "1mo" as "1 month", or an empty text when it isn't a time. */
export function durationText(text: string | null) {
  const time = readDuration(text);
  return time ? `${time.value} ${UNITS[time.unit]}${time.value === 1 ? "" : "s"}` : "";
}

/** Moves a date by a time such as "1mo". */
export function shift(date: string, duration: string, direction = 1) {
  const { value, unit } = readDuration(duration)!;
  const result = new Date(date);
  if (unit === "mo") result.setUTCMonth(result.getUTCMonth() + direction * value);
  else if (unit === "y") result.setUTCFullYear(result.getUTCFullYear() + direction * value);
  else {
    const size = { m: 60_000, h: HOUR, d: DAY, w: 7 * DAY }[unit];
    result.setTime(result.getTime() + direction * value * size);
  }
  return result.toISOString();
}
