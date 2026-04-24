import { startTransition, useEffect, useEffectEvent, useState } from "react";
import {
  ArrowUpRight,
  Orbit,
  Radar,
  Rows4,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AUTH_MESSAGE_TYPE, decodeBrowserAuthPayload } from "@/lib/api";
import { getSectionDefinition, SECTION_DEFINITIONS } from "@/lib/dashboard";
import { loadDashboardState, saveDashboardState } from "@/lib/persistence";
import type { ApiResponseSnapshot, DashboardState, SectionId, UserSession } from "@/lib/types";
import { AuthSectionPanel } from "./components/auth-section-panel";
import { AuthControl } from "./components/auth-control";
import { JsonView } from "./components/json-view";
import { OverviewPanel } from "./components/overview-panel";
import { SectionWorkbench } from "./components/section-workbench";

const TOTAL_ROUTE_COUNT = SECTION_DEFINITIONS.reduce(
  (total, section) => total + section.routeCount,
  0,
);

function App() {
  const [state, setState] = useState(() => loadDashboardState());
  const [activeSectionId, setActiveSectionId] = useState<SectionId>("overview");
  const [lastResponse, setLastResponse] = useState<ApiResponseSnapshot | null>(null);

  function commitState(
    updater: DashboardState | ((previous: DashboardState) => DashboardState),
  ) {
    setState((previous) => {
      const nextState: DashboardState =
        typeof updater === "function"
          ? (updater as (previous: DashboardState) => DashboardState)(previous)
          : updater;
      saveDashboardState(nextState);
      return nextState;
    });
  }

  const handleDiscordSession = useEffectEvent((session: UserSession) => {
    commitState((previous) => ({
      ...previous,
      userSession: session,
      activeAuthMode: "user",
    }));
    setLastResponse({
      ok: true,
      status: 200,
      statusText: "Discord session captured",
      headers: {},
      receivedAt: new Date().toISOString(),
      data: session,
      error: null,
      request: {
        method: "GET",
        path: "auth/discord/callback",
        url: `${state.apiBaseUrl}/auth/discord/callback`,
        authMode: "none",
      },
    });
  });

  useEffect(() => {
    const hash = window.location.hash.replace(/^#/, "");
    if (!hash.includes("discord_auth=")) {
      return;
    }

    const params = new URLSearchParams(hash);
    const encodedPayload = params.get("discord_auth");
    if (!encodedPayload) {
      return;
    }

    try {
      handleDiscordSession(decodeBrowserAuthPayload(encodedPayload));
    } finally {
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}${window.location.search}`,
      );
    }
  }, [handleDiscordSession]);

  useEffect(() => {
    let expectedOrigin = "";
    try {
      expectedOrigin = new URL(state.apiBaseUrl).origin;
    } catch {
      return;
    }

    function onMessage(event: MessageEvent) {
      if (event.origin !== expectedOrigin) {
        return;
      }

      if (event.data?.type !== AUTH_MESSAGE_TYPE) {
        return;
      }

      handleDiscordSession(event.data.payload as UserSession);
    }

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [handleDiscordSession, state.apiBaseUrl]);

  const activeSection = getSectionDefinition(activeSectionId);
  const connectedAuthCount =
    Number(Boolean(state.userSession)) + Number(Boolean(state.serviceSession));

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#06080d] text-stone-100">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(255,190,92,0.16),transparent_24%),radial-gradient(circle_at_78%_12%,rgba(96,165,250,0.18),transparent_26%),radial-gradient(circle_at_50%_100%,rgba(251,191,36,0.10),transparent_32%)]" />
      <div className="pointer-events-none absolute inset-0 opacity-30 [background-image:linear-gradient(rgba(255,255,255,0.05)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.05)_1px,transparent_1px)] [background-size:72px_72px]" />

      <div className="relative mx-auto flex min-h-screen w-full max-w-[1680px] flex-col gap-6 px-4 py-5 lg:px-8">
        <header className="grid gap-4 xl:grid-cols-[1.35fr_0.65fr]">
          <Card className="overflow-hidden border-white/10 bg-white/5 shadow-[0_30px_90px_rgba(0,0,0,0.45)] backdrop-blur-xl">
            <CardContent className="grid gap-8 p-6 lg:grid-cols-[1.3fr_0.7fr] lg:p-8">
              <div className="space-y-5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge className="border-amber-400/25 bg-amber-400/10 text-[10px] uppercase tracking-[0.34em] text-amber-200">
                    NestJS command surface
                  </Badge>
                  <Badge className="border-sky-400/20 bg-sky-400/10 text-[10px] uppercase tracking-[0.34em] text-sky-200">
                    Live API control
                  </Badge>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center gap-3 text-stone-300">
                    <Orbit className="size-5 text-amber-300" />
                    <span className="text-sm uppercase tracking-[0.32em]">
                      Ultimate Music Controller
                    </span>
                  </div>
                  <h1 className="max-w-3xl text-4xl font-semibold tracking-[-0.04em] text-stone-50 md:text-6xl">
                    One dashboard for every authenticated lane in the API.
                  </h1>
                  <p className="max-w-3xl text-sm leading-7 text-stone-300 md:text-base">
                    Discord operators can drive the platform with bearer tokens.
                    Integrations can sign the same requests with shared secrets. The
                    deck below keeps both in one place so you can verify real request
                    flows without leaving the browser.
                  </p>
                </div>

                <div className="flex flex-wrap gap-3">
                  <Button
                    type="button"
                    className="bg-amber-300 text-stone-950 hover:bg-amber-200"
                    onClick={() =>
                      startTransition(() => {
                        setActiveSectionId("auth");
                      })
                    }
                  >
                    Open auth deck
                    <ArrowUpRight className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    className="border-white/10 bg-white/10 text-stone-100 hover:bg-white/15"
                    onClick={() =>
                      startTransition(() => {
                        setActiveSectionId("system");
                      })
                    }
                  >
                    Inspect system lanes
                    <Radar className="size-4" />
                  </Button>
                </div>
              </div>

              <div className="grid gap-3 self-start">
                {[
                  {
                    label: "Connected lanes",
                    value: String(connectedAuthCount),
                    note: "Discord + service",
                  },
                  {
                    label: "Controlled sections",
                    value: String(SECTION_DEFINITIONS.length - 1),
                    note: "Live domains",
                  },
                  {
                    label: "Indexed routes",
                    value: String(TOTAL_ROUTE_COUNT),
                    note: "Verified from controllers",
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="rounded-3xl border border-white/10 bg-black/30 p-4"
                  >
                    <div className="text-[11px] uppercase tracking-[0.32em] text-stone-500">
                      {item.label}
                    </div>
                    <div className="mt-3 text-3xl font-semibold tracking-[-0.05em] text-stone-50">
                      {item.value}
                    </div>
                    <div className="mt-1 text-xs text-stone-400">{item.note}</div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card className="border-white/10 bg-white/5 shadow-[0_30px_90px_rgba(0,0,0,0.45)] backdrop-blur-xl">
            <CardHeader className="space-y-3">
              <div className="flex items-center gap-2 text-stone-100">
                <Sparkles className="size-4 text-amber-300" />
                <CardTitle className="text-base">Deck status</CardTitle>
              </div>
              <CardDescription className="text-stone-400">
                The selected section drives the active workbench. The response inspector
                below always tracks the latest real request.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-3xl border border-white/10 bg-black/30 p-4">
                <div className="mb-2 text-[11px] uppercase tracking-[0.32em] text-stone-500">
                  Active section
                </div>
                <div className="text-xl font-semibold text-stone-50">
                  {activeSection.label}
                </div>
                <div className="mt-1 text-sm text-stone-400">
                  {activeSection.summary}
                </div>
              </div>
              <div className="rounded-3xl border border-white/10 bg-black/30 p-4">
                <div className="mb-2 flex items-center gap-2 text-sm font-medium text-stone-100">
                  <ShieldCheck className="size-4 text-emerald-300" />
                  Current caller
                </div>
                <div className="text-sm text-stone-300">
                  {state.activeAuthMode === "user"
                    ? state.userSession?.user.globalName ||
                      state.userSession?.user.username ||
                      "No Discord session"
                    : state.serviceSession?.clientId || "No service session"}
                </div>
                <div className="mt-1 text-xs text-stone-500">{state.apiBaseUrl}</div>
              </div>
            </CardContent>
          </Card>
        </header>

        <div className="grid flex-1 gap-6 xl:grid-cols-[320px_minmax(0,1fr)]">
          <aside className="space-y-6">
            <Card className="overflow-hidden border-white/10 bg-white/5 shadow-[0_30px_80px_rgba(0,0,0,0.35)] backdrop-blur-xl">
              <CardHeader className="border-b border-white/10">
                <CardTitle className="flex items-center gap-2 text-base text-stone-100">
                  <Rows4 className="size-4 text-amber-300" />
                  Section index
                </CardTitle>
                <CardDescription className="text-stone-400">
                  Select a domain to inspect its live route surface.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <ScrollArea className="h-[26rem]">
                  <div className="space-y-2 p-3">
                    {SECTION_DEFINITIONS.map((section) => {
                      const Icon = section.icon;
                      const isActive = section.id === activeSectionId;

                      return (
                        <Button
                          key={section.id}
                          type="button"
                          variant="ghost"
                          className={[
                            "h-auto w-full justify-start rounded-3xl border px-3 py-3 text-left",
                            isActive
                              ? "border-amber-300/25 bg-amber-300/10 text-stone-50"
                              : "border-transparent bg-transparent text-stone-300 hover:border-white/10 hover:bg-white/5 hover:text-stone-50",
                          ].join(" ")}
                          onClick={() =>
                            startTransition(() => {
                              setActiveSectionId(section.id);
                            })
                          }
                        >
                          <div className="mr-3 rounded-2xl border border-white/10 bg-black/30 p-2">
                            <Icon className="size-4 text-amber-300" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-3">
                              <span className="truncate font-medium">{section.label}</span>
                              {section.routeCount ? (
                                <Badge className="border-white/10 bg-white/10 text-stone-200">
                                  {section.routeCount}
                                </Badge>
                              ) : null}
                            </div>
                            <div className="mt-1 line-clamp-2 text-xs text-stone-400">
                              {section.summary}
                            </div>
                          </div>
                        </Button>
                      );
                    })}
                  </div>
                </ScrollArea>
              </CardContent>
            </Card>

            <AuthControl
              state={state}
              onStateChange={commitState}
              onResponse={setLastResponse}
            />
          </aside>

          <main className="space-y-6">
            <Card className="border-white/10 bg-white/5 shadow-[0_30px_80px_rgba(0,0,0,0.35)] backdrop-blur-xl">
              <CardHeader className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="mb-2 text-[11px] uppercase tracking-[0.32em] text-amber-200">
                      {activeSection.eyebrow}
                    </div>
                    <CardTitle className="text-2xl text-stone-50">
                      {activeSection.label}
                    </CardTitle>
                    <CardDescription className="max-w-3xl text-sm leading-7 text-stone-400">
                      {activeSection.summary}
                    </CardDescription>
                  </div>
                  {activeSection.routeCount ? (
                    <Badge className="border-white/10 bg-white/10 text-stone-200">
                      {activeSection.routeCount} routes
                    </Badge>
                  ) : null}
                </div>
                <Separator className="bg-white/10" />
              </CardHeader>
              <CardContent>
                {activeSection.id === "overview" ? (
                  <OverviewPanel
                    state={state}
                    onStateChange={commitState}
                  />
                ) : activeSection.id === "auth" ? (
                  <AuthSectionPanel state={state} />
                ) : (
                  <SectionWorkbench
                    sectionId={activeSection.id}
                    state={state}
                    onStateChange={commitState}
                    onResponse={setLastResponse}
                  />
                )}
              </CardContent>
            </Card>

            <Card className="border-white/10 bg-white/5 shadow-[0_30px_80px_rgba(0,0,0,0.35)] backdrop-blur-xl">
              <CardHeader>
                <CardTitle className="text-base text-stone-100">
                  Response inspector
                </CardTitle>
                <CardDescription className="text-stone-400">
                  The latest request or auth handshake captured by the dashboard.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {lastResponse ? (
                  <Tabs defaultValue="payload" className="space-y-4">
                    <TabsList className="grid w-full grid-cols-2 rounded-2xl border border-white/10 bg-black/30">
                      <TabsTrigger value="payload">Payload</TabsTrigger>
                      <TabsTrigger value="request">Request</TabsTrigger>
                    </TabsList>
                    <TabsContent value="payload" className="space-y-3">
                      <div className="flex flex-wrap gap-2">
                        <Badge
                          className={
                            lastResponse.ok
                              ? "border-emerald-500/25 bg-emerald-500/15 text-emerald-200"
                              : "border-rose-500/25 bg-rose-500/15 text-rose-200"
                          }
                        >
                          {lastResponse.status} {lastResponse.statusText}
                        </Badge>
                        <Badge className="border-white/10 bg-white/10 text-stone-200">
                          {lastResponse.request.authMode}
                        </Badge>
                        <Badge className="border-white/10 bg-white/10 text-stone-200">
                          {lastResponse.receivedAt}
                        </Badge>
                      </div>
                      <JsonView
                        value={
                          lastResponse.data ??
                          {
                            error: lastResponse.error,
                          }
                        }
                      />
                    </TabsContent>
                    <TabsContent value="request">
                      <JsonView value={lastResponse.request} />
                    </TabsContent>
                  </Tabs>
                ) : (
                  <div className="rounded-3xl border border-dashed border-white/10 bg-black/30 p-8 text-sm leading-7 text-stone-400">
                    No request has been captured yet. Authenticate or trigger a probe to
                    pin the first response here.
                  </div>
                )}
              </CardContent>
            </Card>
          </main>
        </div>
      </div>
    </div>
  );
}

export default App;
