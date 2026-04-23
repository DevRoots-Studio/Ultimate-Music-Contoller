import { useEffect, useState } from "react";
import {
  ArrowRightLeft,
  Cable,
  LogOut,
  RefreshCcw,
  ShieldCheck,
  Waypoints,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { buildApiUrl, requestApi, safeNormalizeApiBaseUrl, summarizeResponse } from "@/lib/api";
import type { ApiResponseSnapshot, DashboardState, ServiceSession, UserSession } from "@/lib/types";

type AuthControlProps = {
  state: DashboardState;
  onStateChange: (
    updater: DashboardState | ((previous: DashboardState) => DashboardState),
  ) => void;
  onResponse: (snapshot: ApiResponseSnapshot) => void;
};

export function AuthControl({
  state,
  onStateChange,
  onResponse,
}: AuthControlProps) {
  const [baseUrlDraft, setBaseUrlDraft] = useState(state.apiBaseUrl);
  const [serviceDraft, setServiceDraft] = useState({
    clientId: state.serviceSession?.clientId || "",
    secret: state.serviceSession?.secret || "",
  });
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [isUserBusy, setIsUserBusy] = useState(false);
  const [isServiceBusy, setIsServiceBusy] = useState(false);

  useEffect(() => {
    setBaseUrlDraft(state.apiBaseUrl);
  }, [state.apiBaseUrl]);

  useEffect(() => {
    setServiceDraft({
      clientId: state.serviceSession?.clientId || "",
      secret: state.serviceSession?.secret || "",
    });
  }, [state.serviceSession?.clientId, state.serviceSession?.secret]);

  function commitBaseUrl() {
    try {
      const normalized = safeNormalizeApiBaseUrl(baseUrlDraft);
      const parsed = new URL(normalized);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        throw new Error();
      }

      onStateChange((previous) => ({
        ...previous,
        apiBaseUrl: normalized,
      }));
      setAuthNotice(`API target locked to ${normalized}`);
      return normalized;
    } catch {
      setAuthNotice("The API base URL must be a valid http(s) URL.");
      return null;
    }
  }

  function switchAuthMode(mode: "user" | "service") {
    onStateChange((previous) => ({
      ...previous,
      activeAuthMode: mode,
    }));
    setAuthNotice(
      mode === "user"
        ? "Discord bearer tokens are now driving requests."
        : "Signed service headers are now driving requests.",
    );
  }

  function startDiscordFlow() {
    const normalizedBaseUrl = commitBaseUrl();
    if (!normalizedBaseUrl) {
      return;
    }

    const returnTo = `${window.location.origin}${window.location.pathname}${window.location.search}`;
    const authUrl = buildApiUrl(normalizedBaseUrl, "auth/discord", {
      return_to: returnTo,
    });
    const popup = window.open(
      authUrl.toString(),
      "umc-discord-auth",
      "popup=yes,width=640,height=760,resizable=yes,scrollbars=yes",
    );

    if (!popup) {
      window.location.assign(authUrl.toString());
    }
  }

  async function refreshDiscordSession() {
    if (!state.userSession) {
      return;
    }

    setIsUserBusy(true);
    const snapshot = await requestApi({
      state,
      authMode: "none",
      path: "auth/refresh",
      method: "POST",
      body: {
        refreshToken: state.userSession.refreshToken,
      },
    });
    onResponse(snapshot);

    if (snapshot.ok && typeof snapshot.data === "object" && snapshot.data !== null) {
      const nextSession = {
        ...(snapshot.data as Omit<UserSession, "receivedAt">),
        receivedAt: new Date().toISOString(),
      } satisfies UserSession;
      onStateChange((previous) => ({
        ...previous,
        userSession: nextSession,
        activeAuthMode: "user",
      }));
      setAuthNotice("Discord access token refreshed.");
    } else {
      setAuthNotice(summarizeResponse(snapshot));
    }

    setIsUserBusy(false);
  }

  async function logoutDiscordSession() {
    if (!state.userSession) {
      return;
    }

    setIsUserBusy(true);
    const snapshot = await requestApi({
      state,
      authMode: "none",
      path: "auth/logout",
      method: "POST",
      body: {
        refreshToken: state.userSession.refreshToken,
      },
    });
    onResponse(snapshot);

    onStateChange((previous) => ({
      ...previous,
      userSession: null,
      activeAuthMode: previous.serviceSession ? "service" : "user",
    }));
    setAuthNotice("Discord session cleared from the browser.");
    setIsUserBusy(false);
  }

  async function connectServiceAccount() {
    const normalizedBaseUrl = commitBaseUrl();
    if (!normalizedBaseUrl) {
      return;
    }

    if (serviceDraft.clientId.trim() === "" || serviceDraft.secret.trim() === "") {
      setAuthNotice("Both the service client ID and shared secret are required.");
      return;
    }

    setIsServiceBusy(true);
    const candidateState: DashboardState = {
      ...state,
      apiBaseUrl: normalizedBaseUrl,
      serviceSession: {
        clientId: serviceDraft.clientId.trim(),
        secret: serviceDraft.secret.trim(),
        connectedAt: new Date().toISOString(),
        lastProbeStatus: null,
        lastProbeAt: null,
      },
    };

    const snapshot = await requestApi({
      state: candidateState,
      authMode: "service",
      path: "system/stats",
    });
    onResponse(snapshot);

    if (snapshot.status === 401 || snapshot.status === 0) {
      setAuthNotice(summarizeResponse(snapshot));
      setIsServiceBusy(false);
      return;
    }

    const nextSession: ServiceSession = {
      clientId: serviceDraft.clientId.trim(),
      secret: serviceDraft.secret.trim(),
      connectedAt: new Date().toISOString(),
      lastProbeStatus: snapshot.status,
      lastProbeAt: new Date().toISOString(),
    };
    onStateChange((previous) => ({
      ...previous,
      apiBaseUrl: normalizedBaseUrl,
      serviceSession: nextSession,
      activeAuthMode: "service",
    }));
    setAuthNotice(
      snapshot.ok
        ? "Service session signed successfully."
        : "Service credentials were accepted, but the probe endpoint denied access.",
    );
    setIsServiceBusy(false);
  }

  function disconnectServiceAccount() {
    onStateChange((previous) => ({
      ...previous,
      serviceSession: null,
      activeAuthMode: previous.userSession ? "user" : "service",
    }));
    setAuthNotice("Service credentials removed from the browser.");
  }

  return (
    <Card className="overflow-hidden border-white/10 bg-white/5 shadow-[0_30px_80px_rgba(0,0,0,0.45)] backdrop-blur-xl">
      <CardHeader className="border-b border-white/10 bg-white/[0.03]">
        <div className="flex items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base text-stone-100">Auth Lattice</CardTitle>
            <CardDescription className="text-stone-400">
              One panel for Discord operators and signed service callers.
            </CardDescription>
          </div>
          <Badge
            variant="secondary"
            className="border-white/10 bg-white/10 text-[10px] uppercase tracking-[0.28em] text-stone-200"
          >
            {state.activeAuthMode}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-5 p-5">
        <div className="space-y-2">
          <Label htmlFor="api-base-url" className="text-stone-300">
            API base URL
          </Label>
          <div className="flex gap-2">
            <Input
              id="api-base-url"
              value={baseUrlDraft}
              onChange={(event) => setBaseUrlDraft(event.target.value)}
              placeholder="http://localhost:3001/api/v1"
              className="border-white/10 bg-black/30 text-stone-50"
            />
            <Button
              type="button"
              variant="secondary"
              className="border-white/10 bg-white/10 text-stone-100 hover:bg-white/15"
              onClick={commitBaseUrl}
            >
              <Waypoints className="size-4" />
              Apply
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant={state.activeAuthMode === "user" ? "default" : "secondary"}
            className={
              state.activeAuthMode === "user"
                ? "bg-amber-300 text-stone-950 hover:bg-amber-200"
                : "border-white/10 bg-white/10 text-stone-100 hover:bg-white/15"
            }
            disabled={!state.userSession}
            onClick={() => switchAuthMode("user")}
          >
            <ArrowRightLeft className="size-4" />
            Use Discord
          </Button>
          <Button
            type="button"
            variant={state.activeAuthMode === "service" ? "default" : "secondary"}
            className={
              state.activeAuthMode === "service"
                ? "bg-amber-300 text-stone-950 hover:bg-amber-200"
                : "border-white/10 bg-white/10 text-stone-100 hover:bg-white/15"
            }
            disabled={!state.serviceSession}
            onClick={() => switchAuthMode("service")}
          >
            <Cable className="size-4" />
            Use Service
          </Button>
        </div>

        <Tabs defaultValue="discord" className="space-y-4">
          <TabsList className="grid w-full grid-cols-2 rounded-2xl border border-white/10 bg-black/30">
            <TabsTrigger value="discord">Discord User</TabsTrigger>
            <TabsTrigger value="service">Service Account</TabsTrigger>
          </TabsList>

          <TabsContent value="discord" className="space-y-3">
            <div className="rounded-3xl border border-white/10 bg-black/30 p-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium text-stone-100">
                    {state.userSession?.user.globalName ||
                      state.userSession?.user.username ||
                      "No Discord user connected"}
                  </div>
                  <div className="text-xs text-stone-400">
                    {state.userSession
                      ? `${state.userSession.user.discordUserId} · ${state.userSession.user.role}`
                      : "Owner IDs in the API env still auto-elevate after login."}
                  </div>
                </div>
                {state.userSession ? (
                  <Badge className="border-emerald-500/30 bg-emerald-500/15 text-emerald-200">
                    Connected
                  </Badge>
                ) : (
                  <Badge className="border-white/10 bg-white/10 text-stone-300">
                    Idle
                  </Badge>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  onClick={startDiscordFlow}
                  className="bg-amber-300 text-stone-950 hover:bg-amber-200"
                >
                  <ShieldCheck className="size-4" />
                  Authenticate with Discord
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  className="border-white/10 bg-white/10 text-stone-100 hover:bg-white/15"
                  disabled={!state.userSession || isUserBusy}
                  onClick={refreshDiscordSession}
                >
                  <RefreshCcw className="size-4" />
                  Refresh token
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  className="border-white/10 bg-white/10 text-stone-100 hover:bg-white/15"
                  disabled={!state.userSession || isUserBusy}
                  onClick={logoutDiscordSession}
                >
                  <LogOut className="size-4" />
                  Logout
                </Button>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="service" className="space-y-3">
            <div className="space-y-3 rounded-3xl border border-white/10 bg-black/30 p-4">
              <div className="space-y-2">
                <Label htmlFor="service-client-id" className="text-stone-300">
                  Service client ID
                </Label>
                <Input
                  id="service-client-id"
                  value={serviceDraft.clientId}
                  onChange={(event) =>
                    setServiceDraft((previous) => ({
                      ...previous,
                      clientId: event.target.value,
                    }))
                  }
                  placeholder="svc-admin"
                  className="border-white/10 bg-black/20 text-stone-50"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="service-secret" className="text-stone-300">
                  Shared secret
                </Label>
                <Input
                  id="service-secret"
                  type="password"
                  value={serviceDraft.secret}
                  onChange={(event) =>
                    setServiceDraft((previous) => ({
                      ...previous,
                      secret: event.target.value,
                    }))
                  }
                  placeholder="Paste the provisioned secret"
                  className="border-white/10 bg-black/20 text-stone-50"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  onClick={connectServiceAccount}
                  disabled={isServiceBusy}
                  className="bg-amber-300 text-stone-950 hover:bg-amber-200"
                >
                  <Cable className="size-4" />
                  Connect service
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  className="border-white/10 bg-white/10 text-stone-100 hover:bg-white/15"
                  disabled={!state.serviceSession}
                  onClick={disconnectServiceAccount}
                >
                  <LogOut className="size-4" />
                  Disconnect
                </Button>
              </div>
              <div className="text-xs text-stone-400">
                Service secrets stay in this browser only and are used to sign the
                exact request path and JSON body.
              </div>
            </div>
          </TabsContent>
        </Tabs>

        {authNotice ? (
          <Alert className="border-amber-400/20 bg-amber-500/10 text-stone-100">
            <ShieldCheck className="size-4" />
            <AlertTitle>Auth status</AlertTitle>
            <AlertDescription>{authNotice}</AlertDescription>
          </Alert>
        ) : null}
      </CardContent>
    </Card>
  );
}

