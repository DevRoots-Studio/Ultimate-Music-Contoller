import type { Me, Subscription } from "@umc/api/contract";
import { ChevronRight, Ticket } from "lucide-react";
import { Link, Navigate } from "react-router";
import { useMine } from "../lib/data";
import { count } from "../lib/format";
import { ButtonLink, Empty, Loaded, PageHead, Panel, State } from "../ui/basics";
import { nameOf, subscriptionState } from "./states";

export function HomePage({ me }: { me: Me }) {
  const mine = useMine();
  return (
    <Loaded query={mine}>
      {(list) => {
        if (list.length === 1 && !me.isSystemOwner) {
          return <Navigate to={`/subscriptions/${list[0]!.id}`} replace />;
        }
        return (
          <>
            <PageHead
              title="My bots"
              actions={
                <ButtonLink to="/redeem" icon={Ticket}>
                  Redeem a code
                </ButtonLink>
              }
            >
              {list.length > 0 && "Choose a server to manage its bots."}
            </PageHead>
            {list.length === 0 ? (
              <Panel>
                <Empty
                  icon={Ticket}
                  title="You don't have any bots yet"
                  action={
                    <ButtonLink to="/redeem" look="primary">
                      Redeem a code
                    </ButtonLink>
                  }
                >
                  A code gives you your own music bots. Someone who already has some can also make
                  you an admin of theirs.
                </Empty>
              </Panel>
            ) : (
              <SubscriptionList items={list} />
            )}
          </>
        );
      }}
    </Loaded>
  );
}

export const SubscriptionList = ({ items }: { items: Subscription[] }) => (
  <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-panel">
    {items.map((entry) => {
      const { tone, label, detail } = subscriptionState(entry);
      return (
        <li key={entry.id}>
          <Link
            to={`/subscriptions/${entry.id}`}
            className="grid items-center gap-x-6 gap-y-1 px-5 py-4 hover:bg-raised focus-visible:-outline-offset-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_auto]"
          >
            <span className="min-w-0">
              <span className="block truncate text-base font-medium">{nameOf(entry)}</span>
              <span className="text-muted">
                {count(entry.botCount, "bot")}
                {entry.botCount < entry.maxBots && ` of ${entry.maxBots}`}
              </span>
            </span>
            <span>
              <State tone={tone}>{label}</State>
              <span className="block text-sm text-muted">{detail}</span>
            </span>
            <ChevronRight className="hidden size-5 text-muted sm:block" aria-hidden />
          </Link>
        </li>
      );
    })}
  </ul>
);
