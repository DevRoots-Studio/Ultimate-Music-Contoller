import { isExpired, formatTimeRemaining } from "@umc/core/utils/helpers.js";
import { plain, timestamp } from "@umc/core/ui/kit.js";

const DAY = 24 * 60 * 60_000;

/** What state a subscription is in, in words, a sign and a colour. */
export function stateOf(subscription) {
  const { status, endsAt } = subscription;
  if (status === "cancelled") return { label: "Cancelled", sign: "⚫", tone: "muted" };
  if (status === "frozen") return { label: "Frozen", sign: "🔵", tone: "info" };
  if (status === "expired" || isExpired(endsAt)) {
    return { label: "Ended", sign: "🔴", tone: "danger" };
  }
  return new Date(endsAt) - Date.now() < 7 * DAY
    ? { label: "Ends soon", sign: "🟡", tone: "warning" }
    : { label: "Active", sign: "🟢", tone: "brand" };
}

export function endLine(subscription) {
  if (subscription.status === "frozen") {
    return `Frozen since ${timestamp(subscription.freezeStartedAt, "D")}. The time doesn't run.`;
  }
  if (subscription.status === "cancelled") return "Cancelled. Its bots are off.";
  const date = timestamp(subscription.endsAt, "D");
  return isExpired(subscription.endsAt)
    ? `Ended on ${date}. Its bots are off.`
    : `Active until ${date} · ${formatTimeRemaining(subscription.endsAt)} left`;
}

/** The server's name, or the last known one when none of the bots is there. */
export function serverName(request, subscription, bots = []) {
  const name =
    request.controller.client.guilds.cache.get(subscription.guildId)?.name ??
    bots.find((bot) => bot.runtime?.serverName)?.runtime.serverName ??
    request.core.bots
      .listBySubscription(subscription.id)
      .map((bot) => request.core.fleet.statusOf(bot.botId)?.serverName)
      .find(Boolean) ??
    subscription.guildName;
  return name ? plain(name, 80) : `Server ${subscription.guildId}`;
}

export function botState(bot) {
  const { runtime } = bot;
  if (runtime?.online) {
    if (!runtime.isInServer) return { sign: "🟠", label: "Not in the server yet. Invite it." };
    if (runtime.playing) {
      const people = runtime.listeners === 1 ? "1 person" : `${runtime.listeners} people`;
      const verb = runtime.playing.paused ? "Paused" : "Playing";
      return { sign: "🎵", label: `${verb} ${plain(runtime.playing.title, 60)} for ${people}` };
    }
    return { sign: "🟢", label: "Ready" };
  }
  if (bot.desiredState === "stopped") return { sign: "⚫", label: "Switched off" };
  return { sign: "🔴", label: runtime?.error ? `Offline: ${plain(runtime.error, 80)}` : "Offline" };
}

export const count = (number, word, many = `${word}s`) => `${number} ${number === 1 ? word : many}`;
