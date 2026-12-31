import {
  keepPreviousData,
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type {
  AuditEntry,
  Bot,
  Changed,
  License,
  LicenseUse,
  LiveEvent,
  LogChannel,
  Me,
  Person,
  PlayerState,
  RedeemedCode,
  ServiceAccount,
  Session,
  Settings,
  Stats,
  Stock,
  Subscription,
  SubscriptionDetails,
  Token,
  Upkeep,
  User,
} from "@umc/api/contract";
import { useEffect } from "react";
import { useToast } from "../ui/toast";
import { API, api, ApiError, messageOf } from "./api";

/** Live events keep pages fresh. This is for the time when they don't arrive. */
const REFRESH = 60_000;

const load = <T>(key: readonly unknown[], path: string) => ({
  queryKey: key,
  queryFn: () => api.get<T>(path),
  refetchInterval: REFRESH,
});

export const useMe = () =>
  useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      try {
        return await api.get<Me>("/me");
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
    staleTime: Infinity,
  });

export const useMine = () => useQuery(load<Subscription[]>(["mine"], "/subscriptions/mine"));
export const useSubscription = (id: string) =>
  useQuery(load<SubscriptionDetails>(["subscription", id], `/subscriptions/${id}`));
export const useBot = (id: string) => useQuery(load<Bot>(["bot", id], `/bots/${id}`));
export const usePlayer = (id: string) =>
  useQuery({
    ...load<{ player: PlayerState | null }>(["player", id], `/bots/${id}/player`),
    refetchInterval: 15_000,
  });
export const useSessions = () => useQuery(load<Session[]>(["sessions"], "/me/sessions"));
export const useRedeemed = () => useQuery(load<RedeemedCode[]>(["redeemed"], "/redeem/history"));

export const useStats = () => useQuery(load<Stats>(["admin", "stats"], "/system/stats"));
export const useAll = (query: string) =>
  useQuery({
    ...load<{ items: Subscription[]; hasMore: boolean }>(
      ["admin", "subscriptions", query],
      `/subscriptions?${query}`,
    ),
    placeholderData: keepPreviousData,
  });
export const useTokens = () =>
  useQuery(load<{ stock: Stock; items: Token[] }>(["admin", "tokens"], "/tokens"));
export const useLicenses = () => useQuery(load<License[]>(["admin", "licenses"], "/licenses"));
export const useLicenseUses = (code: string, enabled: boolean) =>
  useQuery({
    ...load<LicenseUse[]>(["admin", "licenses", code], `/licenses/${code}/usage`),
    enabled,
  });
export const useAudit = (query: string) =>
  useQuery({
    ...load<{ items: AuditEntry[]; hasMore: boolean }>(
      ["admin", "audit", query],
      `/system/audit?${query}`,
    ),
    placeholderData: keepPreviousData,
  });
export const useUsers = () => useQuery(load<User[]>(["admin", "users"], "/system/users"));
export const useSettings = () =>
  useQuery(load<Settings>(["admin", "settings"], "/system/settings"));
export const useLogChannels = () =>
  useQuery(load<LogChannel[]>(["admin", "channels"], "/system/log-channels"));
export const usePrograms = () =>
  useQuery(load<ServiceAccount[]>(["admin", "programs"], "/system/programs"));
export const useUpkeep = () => useQuery(load<Upkeep>(["admin", "upkeep"], "/system/upkeep"));

/** The name of a person for system owners, who may look anyone up. */
export const usePerson = (id: string | null, enabled = true) =>
  useQuery({
    queryKey: ["person", id],
    queryFn: () => api.get<Person>(`/system/people/${id}`),
    enabled: enabled && id !== null && /^\d{17,20}$/.test(id),
    staleTime: Infinity,
  });

/** What has to be asked for again after something happened. */
export function refresh(client: QueryClient, event: LiveEvent) {
  const stale = (...queryKey: unknown[]) => void client.invalidateQueries({ queryKey });
  if (event.botId) {
    stale("player", event.botId);
    stale("bot", event.botId);
  }
  stale(
    "subscription",
    ...(event.type === "change" && event.subscriptionId ? [event.subscriptionId] : []),
  );
  if (event.type !== "player") stale("mine");
  if (event.type === "change") stale("admin");
  else stale("admin", "stats");
}

/**
 * Hears from the server what changes, also what others do in Discord. Only the tab in front listens:
 * a browser opens six connections to one address, so more tabs would block each other.
 */
export function useLiveUpdates() {
  const client = useQueryClient();
  useEffect(() => {
    let source: EventSource | null = null;
    let isFirst = true;
    const listen = () => {
      source ??= new EventSource(`${API}/events`, { withCredentials: true });
      source.onopen = () => {
        // After a break something may have been missed.
        if (!isFirst) void client.invalidateQueries();
        isFirst = false;
      };
      source.onmessage = ({ data }) => refresh(client, JSON.parse(data) as LiveEvent);
    };
    const rest = () => {
      source?.close();
      source = null;
    };
    const update = () => (document.visibilityState === "visible" ? listen() : rest());
    update();
    document.addEventListener("visibilitychange", update);
    window.addEventListener("pageshow", update);
    window.addEventListener("pagehide", rest);
    return () => {
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("pageshow", update);
      window.removeEventListener("pagehide", rest);
      rest();
    };
  }, [client]);
}

interface Work<T> {
  run: () => Promise<T>;
  /** What to say when it worked. */
  done?: string | ((result: T) => string);
  /** Whoever waits for it, such as a form, says what went wrong. */
  isAwaited?: boolean;
}

const isChanged = (value: unknown): value is Changed =>
  typeof value === "object" && value !== null && "subscription" in value && "failed" in value;

/** Does something, shows the result at once and says whether it worked. */
export function useAct() {
  const client = useQueryClient();
  const say = useToast();
  const { mutate, mutateAsync, isPending, variables } = useMutation({
    mutationFn: (work: Work<unknown>) => work.run(),
    onSuccess: (result, { done }) => {
      if (isChanged(result)) {
        client.setQueryData(["subscription", result.subscription.id], result.subscription);
      }
      void client.invalidateQueries();
      const text = typeof done === "function" ? done(result) : done;
      if (isChanged(result) && result.failed.length > 0) {
        const reasons = [...new Set(result.failed.map(({ message }) => message))].join(" ");
        say(
          "warning",
          `${text ?? "Saved."} ${result.failed.length} bot(s) didn't start: ${reasons}`,
        );
      } else if (text) say("success", text);
    },
    onError: (error, { isAwaited }) => {
      if (!isAwaited) say("error", messageOf(error));
    },
  });
  return {
    act: <T>(run: Work<T>["run"], done?: Work<T>["done"]) => mutate({ run, done } as Work<unknown>),
    actAsync: <T>(run: Work<T>["run"], done?: Work<T>["done"]) =>
      mutateAsync({ run, done, isAwaited: true } as Work<unknown>) as Promise<T>,
    isBusy: isPending,
    variables,
  };
}
