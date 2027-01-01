import type { Me } from "@umc/api/contract";
import { useQueryClient } from "@tanstack/react-query";
import { LogOut } from "lucide-react";
import { api } from "../lib/api";
import { useAct, useSessions } from "../lib/data";
import { browserName, formatAgo } from "../lib/format";
import { setTheme, type Theme, useTheme } from "../lib/theme";
import { Button, Loaded, PageHead, Panel } from "../ui/basics";
import { SelectField } from "../ui/forms";

export function AccountPage({ me }: { me: Me }) {
  const client = useQueryClient();
  const { act, isBusy } = useAct();
  const sessions = useSessions();
  const theme = useTheme();
  return (
    <>
      <PageHead
        title={me.name}
        actions={
          <Button
            icon={LogOut}
            onClick={async () => {
              await api.post("/auth/logout").catch(() => {});
              // "me" has to stay: what listens to it wouldn't hear about a new one.
              client.setQueryData(["me"], null);
              client.removeQueries({ predicate: ({ queryKey }) => queryKey[0] !== "me" });
            }}
          >
            Sign out
          </Button>
        }
      >
        {me.isSystemOwner ? "System owner" : "Discord ID"} {me.id}
      </PageHead>
      <div className="max-w-2xl space-y-5">
        <Panel>
          <SelectField
            label="Appearance"
            value={theme}
            onChange={(event) => setTheme(event.target.value as Theme)}
          >
            <option value="system">Like my device</option>
            <option value="dark">Dark</option>
            <option value="light">Light</option>
          </SelectField>
        </Panel>
        <Panel>
          <h2 className="mb-1 text-lg font-semibold">Where you are signed in</h2>
          <p className="mb-3 text-muted">Sign out of a browser that you don't use or don't know.</p>
          <Loaded query={sessions}>
            {(list) => (
              <ul className="divide-y divide-line">
                {list.map((entry) => (
                  <li key={entry.id} className="flex items-center justify-between gap-4 py-3">
                    <span>
                      <span className="block">{browserName(entry.userAgent)}</span>
                      <span className="text-sm text-muted">
                        {entry.isCurrent
                          ? "This browser"
                          : `Last used ${formatAgo(entry.lastUsedAt)}`}
                      </span>
                    </span>
                    {!entry.isCurrent && (
                      <Button
                        disabled={isBusy}
                        onClick={() =>
                          act(
                            () => api.delete(`/me/sessions/${entry.id}`),
                            "That browser was signed out.",
                          )
                        }
                      >
                        Sign out
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Loaded>
        </Panel>
      </div>
    </>
  );
}
