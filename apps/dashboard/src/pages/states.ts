import type { Bot, Subscription } from "@umc/api/contract";
import { count, formatDay, timeLeft } from "../lib/format";
import type { Tone } from "../ui/basics";

export function subscriptionState({ status, endsAt }: Subscription): {
  tone: Tone;
  label: string;
  detail: string;
} {
  if (status === "cancelled")
    return { tone: "off", label: "Cancelled", detail: "Its bots are off" };
  if (status === "frozen") {
    return { tone: "info", label: "Frozen", detail: "The time doesn't run" };
  }
  const left = timeLeft(endsAt);
  if (status === "expired" || !left) {
    return { tone: "bad", label: "Ended", detail: `on ${formatDay(endsAt)}` };
  }
  return {
    tone: left.days < 7 ? "warn" : "good",
    label: left.days < 7 ? "Ends soon" : "Active",
    detail: `${left.text} left, until ${formatDay(endsAt)}`,
  };
}

export function botState(bot: Bot): { tone: Tone; label: string } {
  if (bot.online) {
    if (!bot.isInServer) return { tone: "warn", label: "Not in the server yet" };
    if (bot.playing) {
      const verb = bot.playing.paused ? "Paused" : "Playing";
      return { tone: "good", label: `${verb} for ${count(bot.listeners, "person", "people")}` };
    }
    return { tone: "good", label: "Ready" };
  }
  if (bot.desiredState === "stopped") return { tone: "off", label: "Switched off" };
  return { tone: "bad", label: "Offline" };
}

export const nameOf = (subscription: Pick<Subscription, "serverName" | "guildId">) =>
  subscription.serverName ?? `Server ${subscription.guildId}`;
