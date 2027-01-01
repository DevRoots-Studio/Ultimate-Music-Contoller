/**
 * What the API sends and takes. The dashboard imports these types, so a change here that breaks it
 * shows up in its type check.
 */

export type Level = "admin" | "owner" | "system";

export interface Me {
  id: string;
  name: string;
  avatarUrl: string | null;
  isSystemOwner: boolean;
}

export type SubscriptionStatus = "active" | "frozen" | "expired" | "cancelled";

export interface Subscription {
  id: string;
  ownerId: string;
  guildId: string;
  /** Null until one of its bots has been in the server. */
  serverName: string | null;
  status: SubscriptionStatus;
  isRunning: boolean;
  maxBots: number;
  botCount: number;
  prefix: string;
  startsAt: string;
  endsAt: string;
  freezeUsed: boolean;
  freezeStartedAt: string | null;
  createdAt: string;
  /** What the person who asks may do with it. */
  level: Level;
}

export interface Person {
  id: string;
  name: string | null;
  avatarUrl: string | null;
}

export interface SubscriptionDetails extends Subscription {
  owner: Person;
  admins: Person[];
  bots: Bot[];
}

export interface Profile {
  name: string | null;
  avatarUrl: string | null;
  bannerUrl: string | null;
  statusText: string | null;
  activityType: string | null;
  activity: string | null;
  permChannelId: string | null;
  controlPanelImageUrl: string | null;
}

export interface NowPlaying {
  title: string;
  artist: string;
  thumbnail: string | null;
  paused: boolean;
}

export interface Bot {
  id: string;
  subscriptionId: string;
  guildId: string;
  slot: number;
  name: string;
  avatarUrl: string | null;
  inviteUrl: string;
  /** "stopped" when someone switched it off. */
  desiredState: "running" | "stopped";
  online: boolean;
  isInServer: boolean;
  serverName: string | null;
  ping: number | null;
  /** Whether it can read commands in chat. */
  readsChat: boolean | null;
  listeners: number;
  queued: number;
  playing: NowPlaying | null;
  error: string | null;
  profile: Profile;
}

export interface Song {
  title: string;
  artist: string;
  url: string;
  thumbnail: string | null;
  duration: number;
  live: boolean;
}

export interface PlayerState {
  status: "idle" | "loading" | "playing" | "paused";
  current: Song | null;
  position: number;
  upcoming: Song[];
  upcomingTotal: number;
  canGoBack: boolean;
  volume: number;
  loop: "off" | "track" | "queue";
  filter: string;
  autoplay: boolean;
  channelId: string | null;
  listeners: number;
  channels: { id: string; name: string; people: number }[];
}

export interface PlayerCommand {
  action: string;
  value?: string | number | boolean;
  to?: number;
  query?: string;
  channelId?: string;
}

/** The change is saved. The bots in `failed` didn't start and are tried again. */
export interface Changed {
  subscription: SubscriptionDetails;
  failed: { botId: string; message: string }[];
}

export interface Token {
  clientId: string;
  name: string | null;
  avatarUrl: string | null;
  state: "available" | "assigned" | "broken" | "disabled" | "revoked";
  botId: string | null;
  subscriptionId: string | null;
  notes: string | null;
  addedAt: string;
  lastValidatedAt: string | null;
  lastValidationError: string | null;
}

export interface Stock {
  total: number;
  available: number;
  assigned: number;
  invalid: number;
}

export interface License {
  code: string;
  duration: string;
  durationText: string;
  maxUses: number;
  maxBotsPerUse: number;
  usedCount: number;
  note: string | null;
  status: "active" | "used" | "expired" | "disabled";
  createdAt: string;
  createdBy: string;
  expiresAt: string | null;
}

export interface LicenseUse {
  id: number;
  redeemedBy: string;
  beneficiaryId: string;
  subscriptionId: string | null;
  operation: string;
  createdAt: string;
}

/** What someone with the code may know about it. */
export interface CodeOffer {
  code: string;
  durationText: string;
  bots: number;
}

export interface RedeemedCode {
  code: string;
  subscriptionId: string | null;
  durationText: string;
  createdAt: string;
}

export interface AuditEntry {
  id: number;
  createdAt: string;
  category: string;
  action: string;
  status: "success" | "failed";
  userId: string | null;
  botId: string | null;
  subscriptionId: string | null;
  licenseCode: string | null;
  details: Record<string, unknown>;
}

export interface Stats {
  subscriptions: {
    total: number;
    active: number;
    expired: number;
    frozen: number;
    cancelled: number;
    expiring: number;
  };
  bots: { total: number; online: number; playing: number; listeners: number; problems: number };
  tokens: Stock;
  licenses: { total: number; active: number };
  topTracks: { url: string; title: string; plays: number }[];
  playsPerDay: { day: string; plays: number }[];
  process: { uptimeSeconds: number; memoryBytes: number; node: string };
}

export interface Upkeep {
  ok: boolean;
  issues: { problem: string; count: number; canRepair: boolean }[];
  backups: { name: string; size: number; createdAt: string }[];
}

export interface Settings {
  ownerIds: string[];
  /** From the environment. They can't be removed here. */
  fixedOwnerIds: string[];
  ramadanMode: boolean;
  contentGuardReady: boolean;
  newComponents: boolean;
  defaultLocale: "en" | "ar";
  accentColor: string | null;
}

export interface LogChannel {
  category: string;
  label: string;
  channelId: string | null;
  enabled: boolean;
}

export interface User {
  id: string;
  name: string;
  avatarUrl: string | null;
  isSystemOwner: boolean;
  disabled: boolean;
  subscriptions: number;
  sessions: number;
  lastLoginAt: string | null;
}

export interface Session {
  id: string;
  userAgent: string | null;
  createdAt: string;
  lastUsedAt: string;
  isCurrent: boolean;
}

/** `read` allows looking at everything, the others allow changes in their area. */
export type Scope = "read" | "subscriptions" | "bots" | "tokens" | "licenses" | "system";

export interface ServiceAccount {
  id: string;
  name: string;
  scopes: Scope[];
  disabled: boolean;
  createdAt: string;
  lastUsedAt: string | null;
}

/** Sent over /events. The page asks for the data it shows again. */
export interface LiveEvent {
  type: "bot" | "player" | "change";
  botId?: string;
  subscriptionId?: string;
}

export interface ErrorBody {
  error: { code: string; message: string; fields?: Record<string, string> };
}
