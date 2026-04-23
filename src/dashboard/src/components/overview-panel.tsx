import { useQuery } from "@tanstack/react-query";
import { Activity, Bot, Radar, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requestApi, summarizeResponse } from "@/lib/api";
import type { DashboardState } from "@/lib/types";
import { JsonView } from "./json-view";

type OverviewPanelProps = {
  state: DashboardState;
  onStateChange: (
    updater: DashboardState | ((previous: DashboardState) => DashboardState),
  ) => void;
};

function MetricCard(props: {
  title: string;
  description: string;
  value: string;
  badge: string;
}) {
  return (
    <Card className="border-white/10 bg-white/5 shadow-[0_20px_60px_rgba(0,0,0,0.35)] backdrop-blur-xl">
      <CardHeader className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <CardTitle className="text-base text-stone-100">{props.title}</CardTitle>
          <Badge className="border-white/10 bg-white/10 text-stone-200">
            {props.badge}
          </Badge>
        </div>
        <CardDescription className="text-stone-400">
          {props.description}
        </CardDescription>
      </CardHeader>
      <CardContent className="text-3xl font-semibold tracking-tight text-stone-50">
        {props.value}
      </CardContent>
    </Card>
  );
}

export function OverviewPanel({
  state,
  onStateChange,
}: OverviewPanelProps) {
  const authFingerprint = [
    state.activeAuthMode,
    state.userSession?.accessToken,
    state.serviceSession?.clientId,
    state.apiBaseUrl,
  ].join(":");

  const systemStatsQuery = useQuery({
    queryKey: ["overview", "system-stats", authFingerprint],
    enabled: Boolean(state.userSession || state.serviceSession),
    retry: false,
    queryFn: async () => {
      const snapshot = await requestApi({
        state,
        path: "system/stats",
        onUserSessionChange: (session) => {
          onStateChange((previous) => ({
            ...previous,
            userSession: session,
            activeAuthMode:
              session || !previous.serviceSession ? previous.activeAuthMode : "service",
          }));
        },
      });
      return snapshot;
    },
  });

  const tokenHealthQuery = useQuery({
    queryKey: ["overview", "token-pool", authFingerprint],
    enabled: Boolean(state.userSession || state.serviceSession),
    retry: false,
    queryFn: async () =>
      requestApi({
        state,
        path: "tokens/pool-health",
        onUserSessionChange: (session) => {
          onStateChange((previous) => ({
            ...previous,
            userSession: session,
          }));
        },
      }),
  });

  const meQuery = useQuery({
    queryKey: ["overview", "me", state.userSession?.accessToken, state.apiBaseUrl],
    enabled: Boolean(state.userSession),
    retry: false,
    queryFn: async () =>
      requestApi({
        state,
        authMode: "user",
        path: "auth/me",
        onUserSessionChange: (session) => {
          onStateChange((previous) => ({
            ...previous,
            userSession: session,
          }));
        },
      }),
  });

  const currentActorLabel =
    state.activeAuthMode === "user"
      ? state.userSession?.user.globalName || state.userSession?.user.username || "No user"
      : state.serviceSession?.clientId || "No service";

  const statsPayload =
    systemStatsQuery.data?.ok && typeof systemStatsQuery.data.data === "object"
      ? (systemStatsQuery.data.data as Record<string, unknown>)
      : null;
  const poolPayload =
    tokenHealthQuery.data?.ok && typeof tokenHealthQuery.data.data === "object"
      ? (tokenHealthQuery.data.data as Record<string, unknown>)
      : null;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 xl:grid-cols-3">
        <MetricCard
          title="Active Caller"
          description="The identity currently signing or authorizing outbound requests."
          value={currentActorLabel}
          badge={state.activeAuthMode}
        />
        <MetricCard
          title="Subscriptions"
          description="Live count reported by the backend stats surface."
          value={String(statsPayload?.subscriptionCount ?? "n/a")}
          badge="system"
        />
        <MetricCard
          title="Token Pool"
          description="Current stock health from the token allocator."
          value={String(poolPayload?.healthyTokens ?? poolPayload?.available ?? "n/a")}
          badge="tokens"
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.1fr_0.9fr]">
        <Card className="border-white/10 bg-white/5 shadow-[0_30px_80px_rgba(0,0,0,0.35)] backdrop-blur-xl">
          <CardHeader>
            <div className="flex items-center gap-2 text-stone-100">
              <Radar className="size-4 text-amber-300" />
              <CardTitle className="text-base">Live system telemetry</CardTitle>
            </div>
            <CardDescription className="text-stone-400">
              The overview probes use the same auth mode and same request executor as the
              rest of the dashboard.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-3xl border border-white/10 bg-black/30 p-4">
                <div className="mb-2 flex items-center gap-2 text-sm font-medium text-stone-100">
                  <Activity className="size-4 text-sky-300" />
                  `/system/stats`
                </div>
                <div className="text-xs text-stone-400">
                  {systemStatsQuery.data
                    ? summarizeResponse(systemStatsQuery.data)
                    : "Waiting for a connected session."}
                </div>
              </div>
              <div className="rounded-3xl border border-white/10 bg-black/30 p-4">
                <div className="mb-2 flex items-center gap-2 text-sm font-medium text-stone-100">
                  <Bot className="size-4 text-amber-300" />
                  `/tokens/pool-health`
                </div>
                <div className="text-xs text-stone-400">
                  {tokenHealthQuery.data
                    ? summarizeResponse(tokenHealthQuery.data)
                    : "Waiting for a connected session."}
                </div>
              </div>
            </div>

            <JsonView
              value={{
                stats: systemStatsQuery.data?.data ?? systemStatsQuery.data?.error ?? null,
                poolHealth:
                  tokenHealthQuery.data?.data ?? tokenHealthQuery.data?.error ?? null,
              }}
            />
          </CardContent>
        </Card>

        <Card className="border-white/10 bg-white/5 shadow-[0_30px_80px_rgba(0,0,0,0.35)] backdrop-blur-xl">
          <CardHeader>
            <div className="flex items-center gap-2 text-stone-100">
              <ShieldCheck className="size-4 text-emerald-300" />
              <CardTitle className="text-base">Identity pulse</CardTitle>
            </div>
            <CardDescription className="text-stone-400">
              Discord actor inspection and the latest response pinned by the live probes.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-3xl border border-white/10 bg-black/30 p-4">
              <div className="mb-2 text-sm font-medium text-stone-100">`/auth/me`</div>
              <div className="text-xs text-stone-400">
                {meQuery.data
                  ? summarizeResponse(meQuery.data)
                  : "Connect a Discord user to read the current actor snapshot."}
              </div>
            </div>
            <JsonView
              value={
                meQuery.data?.data ??
                state.userSession?.user ??
                {
                  message: "No user identity has been loaded yet.",
                }
              }
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
