import type { Me, SubscriptionDetails } from "@umc/api/contract";
import { Play, RotateCw, Square } from "lucide-react";
import { NavLink, useParams } from "react-router";
import { api } from "../../lib/api";
import { useAct, useSubscription } from "../../lib/data";
import { Button, cn, Loaded, PageHead, State } from "../../ui/basics";
import { nameOf, subscriptionState } from "../states";
import { BotList } from "./BotList";
import { ManagePanel } from "./ManagePanel";
import { PeoplePanel } from "./PeoplePanel";

export function Tabs({ base, items }: { base: string; items: [path: string, label: string][] }) {
  return (
    <nav
      aria-label="Parts of this page"
      className="mb-6 flex gap-1 overflow-x-auto border-b border-line"
    >
      {items.map(([path, label]) => (
        <NavLink
          key={path}
          end
          replace
          to={path ? `${base}/${path}` : base}
          className={({ isActive }) =>
            cn(
              "px-3 pb-2.5 pt-1 whitespace-nowrap text-muted hover:text-text focus-visible:-outline-offset-2",
              isActive && "font-medium text-text shadow-[inset_0_-2px_var(--accent)]",
            )
          }
        >
          {label}
        </NavLink>
      ))}
    </nav>
  );
}

export function SubscriptionPage({ me }: { me: Me }) {
  const { id = "", tab } = useParams();
  const query = useSubscription(id);
  return (
    <Loaded query={query}>
      {(entry) => <Subscription key={id} me={me} entry={entry} tab={tab} />}
    </Loaded>
  );
}

function Subscription({ me, entry, tab }: { me: Me; entry: SubscriptionDetails; tab?: string }) {
  const { act, isBusy } = useAct();
  const { tone, label, detail } = subscriptionState(entry);
  const base = `/subscriptions/${entry.id}`;
  const all = (action: string, done: string) =>
    act(() => api.post(`/subscriptions/${entry.id}/${action}`), done);
  const isOwner = entry.level !== "admin";
  const active = entry.bots.some((bot) => bot.online || bot.desiredState === "running");
  return (
    <>
      <PageHead
        title={nameOf(entry)}
        actions={
          entry.bots.length > 0 && (
            <>
              {active ? (
                <Button
                  icon={Square}
                  disabled={isBusy}
                  onClick={() => all("stop", "All bots are off.")}
                >
                  Stop all
                </Button>
              ) : (
                <Button
                  icon={Play}
                  look="primary"
                  disabled={isBusy || !entry.isRunning}
                  onClick={() => all("start", "All bots are on.")}
                >
                  Start all
                </Button>
              )}
              <Button
                icon={RotateCw}
                disabled={isBusy || !entry.isRunning}
                onClick={() => all("restart", "All bots were restarted.")}
              >
                Restart all
              </Button>
            </>
          )
        }
      >
        <State tone={tone}>{label}</State> <span className="ms-2">{detail}</span>
      </PageHead>
      <Tabs
        base={base}
        items={[
          ["", "Bots"],
          ["people", "People"],
          ...(isOwner ? [["manage", "Manage"] as [string, string]] : []),
        ]}
      />
      {tab === "people" ? (
        <PeoplePanel entry={entry} />
      ) : tab === "manage" && isOwner ? (
        <ManagePanel me={me} entry={entry} />
      ) : (
        <BotList entry={entry} />
      )}
    </>
  );
}
