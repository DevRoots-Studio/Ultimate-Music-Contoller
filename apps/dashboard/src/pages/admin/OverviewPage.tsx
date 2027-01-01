import type { Stats, Upkeep } from "@umc/api/contract";
import { ChevronRight, CircleCheck, TriangleAlert } from "lucide-react";
import { Link } from "react-router";
import { useStats, useUpkeep } from "../../lib/data";
import { count, formatNumber } from "../../lib/format";
import { Loaded, PageHead, Panel } from "../../ui/basics";
import { PlaysChart } from "./PlaysChart";

export function OverviewPage() {
  const stats = useStats();
  const upkeep = useUpkeep().data;
  return (
    <>
      <PageHead title="Overview" />
      <Loaded query={stats}>{(data) => <Overview stats={data} upkeep={upkeep} />}</Loaded>
    </>
  );
}

/** What needs someone to look at it, most urgent first. */
function attention(stats: Stats, upkeep?: Upkeep): { text: string; to: string }[] {
  const { bots, tokens, subscriptions } = stats;
  return [
    bots.problems > 0 && {
      text: `${count(bots.problems, "bot has", "bots have")} a problem and can't go online`,
      to: "/system/subscriptions",
    },
    tokens.invalid > 0 && {
      text: `${count(tokens.invalid, "token doesn't", "tokens don't")} work any more`,
      to: "/system/tokens",
    },
    tokens.available === 0 && {
      text: "No free tokens are left, so new codes can't be redeemed",
      to: "/system/tokens",
    },
    subscriptions.expiring > 0 && {
      text: `${count(subscriptions.expiring, "subscription ends", "subscriptions end")} within a week`,
      to: "/system/subscriptions?status=active",
    },
    upkeep &&
      !upkeep.ok && {
        text: `${count(upkeep.issues.length, "problem")} in the data`,
        to: "/system/settings/upkeep",
      },
  ].filter((entry) => entry !== undefined && entry !== false);
}

function Overview({ stats, upkeep }: { stats: Stats; upkeep?: Upkeep }) {
  const { bots, subscriptions, tokens, licenses, topTracks, process } = stats;
  const todo = attention(stats, upkeep);
  const days = Math.floor(process.uptimeSeconds / 86_400);
  const hours = Math.floor(process.uptimeSeconds / 3_600);
  const running =
    days > 0 ? count(days, "day") : hours > 0 ? count(hours, "hour") : "less than an hour";
  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <div className="space-y-5">
        <Panel className="p-0">
          <div className="grid sm:grid-cols-[1.3fr_1fr]">
            <div className="border-b border-line p-5 sm:border-e sm:border-b-0">
              <p className="text-5xl font-semibold tracking-tight">
                {formatNumber(bots.playing)}
                <span className="ms-3 text-xl font-medium tracking-normal">
                  {bots.playing === 1 ? "bot plays" : "bots play"} music now
                </span>
              </p>
              <p className="mt-2 text-muted">
                {count(bots.listeners, "person listens", "people listen")}.{" "}
                {formatNumber(bots.online)} of {count(bots.total, "bot is", "bots are")} online.
              </p>
            </div>
            <dl className="grid content-center gap-y-1.5 p-5 [&>div]:flex [&>div]:justify-between [&_dd]:font-medium [&_dd]:tabular-nums [&_dt]:text-muted">
              <div>
                <dt>Active subscriptions</dt>
                <dd>{formatNumber(subscriptions.active)}</dd>
              </div>
              <div>
                <dt>Frozen</dt>
                <dd>{formatNumber(subscriptions.frozen)}</dd>
              </div>
              <div>
                <dt>Free tokens</dt>
                <dd>{formatNumber(tokens.available)}</dd>
              </div>
              <div>
                <dt>Codes to redeem</dt>
                <dd>{formatNumber(licenses.active)}</dd>
              </div>
            </dl>
          </div>
        </Panel>
        <Panel>
          <PlaysChart known={stats.playsPerDay} />
        </Panel>
      </div>
      <div className="space-y-5">
        <Panel>
          <h2 className="mb-2 text-lg font-semibold">Needs attention</h2>
          {todo.length === 0 ? (
            <p className="flex items-center gap-3 py-1 text-muted">
              <CircleCheck className="size-5 text-brand" aria-hidden />
              Nothing right now.
            </p>
          ) : (
            <ul className="-mx-2">
              {todo.map(({ text, to }) => (
                <li key={text}>
                  <Link
                    to={to}
                    className="flex items-center gap-3 rounded-md px-2 py-2.5 hover:bg-raised"
                  >
                    <TriangleAlert className="size-5 shrink-0 text-warn" aria-hidden />
                    <span className="flex-1">{text}</span>
                    <ChevronRight
                      className="size-4 shrink-0 text-muted rtl:rotate-180"
                      aria-hidden
                    />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel>
          <h2 className="mb-2 text-lg font-semibold">Most played in 30 days</h2>
          {topTracks.length === 0 ? (
            <p className="text-muted">Nothing was played yet.</p>
          ) : (
            <ol className="divide-y divide-line">
              {topTracks.map(({ url, title, plays }) => (
                <li key={url} className="flex items-baseline justify-between gap-4 py-2">
                  <a
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    className="min-w-0 truncate hover:underline"
                  >
                    {title}
                  </a>
                  <span className="shrink-0 text-muted tabular-nums">{count(plays, "play")}</span>
                </li>
              ))}
            </ol>
          )}
        </Panel>
        <p className="px-1 text-sm text-muted">
          Running for {running}, using {Math.round(process.memoryBytes / 1024 / 1024)} MB of memory,
          on Node.js {process.node.replace("v", "")}.
        </p>
      </div>
    </div>
  );
}
