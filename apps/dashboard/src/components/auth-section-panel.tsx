import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DashboardState } from "@/lib/types";
import { JsonView } from "./json-view";

type AuthSectionPanelProps = {
  state: DashboardState;
};

export function AuthSectionPanel({ state }: AuthSectionPanelProps) {
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card className="border-white/10 bg-white/5 shadow-[0_20px_60px_rgba(0,0,0,0.3)] backdrop-blur-xl">
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base text-stone-100">Discord user lane</CardTitle>
              <CardDescription className="text-stone-400">
                Driven by `/auth/discord`, `/auth/refresh`, `/auth/me`, and `/auth/logout`.
              </CardDescription>
            </div>
            <Badge className="border-white/10 bg-white/10 text-stone-200">
              {state.userSession ? "connected" : "idle"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-3xl border border-white/10 bg-black/30 p-4 text-sm leading-7 text-stone-300">
            Start the OAuth flow from the sidebar. When the callback returns, the deck
            stores the JWT and refresh token locally, then uses them for every bearer
            request until you refresh or logout.
          </div>
          <JsonView
            value={
              state.userSession ?? {
                message: "No Discord user session has been captured yet.",
              }
            }
          />
        </CardContent>
      </Card>

      <Card className="border-white/10 bg-white/5 shadow-[0_20px_60px_rgba(0,0,0,0.3)] backdrop-blur-xl">
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base text-stone-100">Service lane</CardTitle>
              <CardDescription className="text-stone-400">
                Signed with the same HMAC header contract as external servers.
              </CardDescription>
            </div>
            <Badge className="border-white/10 bg-white/10 text-stone-200">
              {state.serviceSession ? "connected" : "idle"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-3xl border border-white/10 bg-black/30 p-4 text-sm leading-7 text-stone-300">
            The shared secret never leaves this browser except as an HMAC signature. Every
            request signs the timestamp, nonce, HTTP method, API path, and JSON body.
          </div>
          <JsonView
            value={
              state.serviceSession
                ? {
                    ...state.serviceSession,
                    secret: "********",
                  }
                : {
                    message: "No service credentials have been connected yet.",
                  }
            }
          />
        </CardContent>
      </Card>
    </div>
  );
}
