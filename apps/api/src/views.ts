import type { Core } from "@umc/core/Core.js";
import { formatDuration } from "@umc/core/utils/helpers.js";
import type {
  Bot,
  Changed,
  Level,
  License,
  Person,
  Profile,
  Subscription,
  SubscriptionDetails,
  Token,
} from "./contract.js";
import type { Actor } from "./http/access.js";

/* The core gives plain rows of the database. Here they become what the contract promises, and
   everything that isn't meant for the outside stays behind. */
/* eslint-disable @typescript-eslint/no-explicit-any */

export async function personView(core: Core, id: string): Promise<Person> {
  const found = (await core.discord.user(id)) as Person | null;
  return { id, name: found?.name ?? null, avatarUrl: found?.avatarUrl ?? null };
}

const NO_PROFILE: Profile = {
  ...{ name: null, avatarUrl: null, bannerUrl: null, statusText: null, activityType: null },
  ...{ activity: null, permChannelId: null, controlPanelImageUrl: null },
};

export function profileView(profile: any): Profile {
  const keys = Object.keys(NO_PROFILE) as (keyof Profile)[];
  return Object.fromEntries(keys.map((key) => [key, profile?.[key] ?? null])) as unknown as Profile;
}

export async function botView(core: Core, botId: string): Promise<Bot> {
  const bot = (await core.bots.describe(botId)) as any;
  const runtime = bot.runtime;
  return {
    id: bot.botId,
    subscriptionId: bot.subscriptionId,
    guildId: bot.guildId,
    slot: bot.slot,
    name: bot.name,
    avatarUrl: bot.avatarUrl,
    inviteUrl: bot.inviteUrl,
    desiredState: bot.desiredState,
    online: bot.online,
    isInServer: Boolean(runtime?.isInServer),
    serverName: runtime?.serverName ?? null,
    ping: runtime?.online ? runtime.ping : null,
    readsChat: runtime?.online ? runtime.messageContent : null,
    listeners: runtime?.listeners ?? 0,
    queued: runtime?.queued ?? 0,
    playing: runtime?.playing
      ? {
          title: runtime.playing.title,
          artist: runtime.playing.artist,
          thumbnail: runtime.playing.thumbnail ?? null,
          paused: runtime.playing.paused,
        }
      : null,
    error: runtime?.error ?? null,
    profile: profileView(bot.profile),
  };
}

export function subscriptionView(core: Core, subscription: any, actor: Actor): Subscription {
  const bots = core.bots.listBySubscription(subscription.id) as { botId: string }[];
  const names = bots.map(({ botId }) => (core.fleet.statusOf(botId) as any)?.serverName);
  const level = actor.type === "service" ? "system" : core.access.levelOf(actor.id, subscription);
  return {
    id: subscription.id,
    ownerId: subscription.ownerId,
    guildId: subscription.guildId,
    serverName: names.find(Boolean) ?? subscription.guildName,
    status: subscription.status,
    isRunning: core.subscriptions.isRunning(subscription),
    maxBots: subscription.maxBots,
    botCount: bots.length,
    prefix: subscription.prefix ?? "",
    startsAt: subscription.startsAt,
    endsAt: subscription.endsAt,
    freezeUsed: Boolean(subscription.freezeUsed),
    freezeStartedAt: subscription.freezeStartedAt,
    createdAt: subscription.createdAt,
    level: level as Level,
  };
}

export async function subscriptionDetails(
  core: Core,
  id: string,
  actor: Actor,
): Promise<SubscriptionDetails> {
  const subscription = core.subscriptions.get(id);
  const bots = core.bots.listBySubscription(id) as { botId: string }[];
  const admins = core.subscriptions.listAdmins(id) as { userId: string }[];
  const [owner, people, views] = await Promise.all([
    personView(core, subscription.ownerId),
    Promise.all(admins.map(({ userId }) => personView(core, userId))),
    Promise.all(bots.map(({ botId }) => botView(core, botId))),
  ]);
  return { ...subscriptionView(core, subscription, actor), owner, admins: people, bots: views };
}

export async function changed(
  core: Core,
  id: string,
  actor: Actor,
  failed: Changed["failed"] = [],
): Promise<Changed> {
  return { subscription: await subscriptionDetails(core, id, actor), failed };
}

export async function tokenView(core: Core, token: any): Promise<Token> {
  const person = await personView(core, token.clientId);
  return {
    clientId: token.clientId,
    name: person.name,
    avatarUrl: person.avatarUrl,
    state: token.state,
    botId: token.botId,
    subscriptionId: token.subscriptionId,
    notes: token.notes,
    addedAt: token.addedAt,
    lastValidatedAt: token.lastValidatedAt,
    lastValidationError: token.lastValidationError,
  };
}

export const licenseView = (license: any): License => ({
  code: license.code,
  duration: license.duration,
  durationText: formatDuration(license.duration),
  maxUses: license.maxUses,
  maxBotsPerUse: license.maxBotsPerUse,
  usedCount: license.usedCount,
  note: license.note,
  status: license.status,
  createdAt: license.createdAt,
  createdBy: license.createdBy,
  expiresAt: license.expiresAt,
});
