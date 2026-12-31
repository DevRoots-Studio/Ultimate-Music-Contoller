import type { Bot, Me } from "@umc/api/contract";
import { ArrowLeft, Play, RotateCw, Square, UserPlus } from "lucide-react";
import { Link, useParams } from "react-router";
import { api } from "../../lib/api";
import { useAct, useBot, useSubscription } from "../../lib/data";
import { Avatar, Button, Loaded, OutsideLink, State } from "../../ui/basics";
import { botState, nameOf } from "../states";
import { Tabs } from "../subscription/SubscriptionPage";
import { LookPanel } from "./LookPanel";
import { PlayerPanel } from "./PlayerPanel";
import { SetupPanel } from "./SetupPanel";

export function BotPage({ me }: { me: Me }) {
  const { id = "", tab } = useParams();
  const query = useBot(id);
  return <Loaded query={query}>{(bot) => <BotView key={id} me={me} bot={bot} tab={tab} />}</Loaded>;
}

function BotView({ me, bot, tab }: { me: Me; bot: Bot; tab?: string }) {
  const { act, isBusy } = useAct();
  const subscription = useSubscription(bot.subscriptionId).data;
  const { tone, label } = botState(bot);
  const run = (action: string, done: string) =>
    act(() => api.post(`/bots/${bot.id}/${action}`), `${bot.name} ${done}`);
  const canRun = subscription?.isRunning ?? false;
  return (
    <>
      <title>{`${bot.name} · Ultimate Music Controller`}</title>
      <Link
        to={`/subscriptions/${bot.subscriptionId}`}
        className="mb-4 inline-flex items-center gap-2 rounded-sm text-muted hover:text-text"
      >
        <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden />
        {subscription ? nameOf(subscription) : "All bots"}
      </Link>
      <header className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-4">
        <Avatar url={bot.avatarUrl} name={bot.name} className="size-16 rounded-lg text-2xl" />
        <div className="min-w-0 flex-1 basis-52">
          <h1 className="text-2xl font-semibold tracking-tight break-words">{bot.name}</h1>
          <State tone={tone}>{label}</State>
        </div>
        <div className="flex flex-wrap gap-2">
          {bot.online && !bot.isInServer && (
            <OutsideLink href={bot.inviteUrl} look="primary" icon={UserPlus}>
              Invite to the server
            </OutsideLink>
          )}
          {bot.online || bot.desiredState === "running" ? (
            <Button icon={Square} disabled={isBusy} onClick={() => run("stop", "is off.")}>
              Stop
            </Button>
          ) : (
            <Button
              icon={Play}
              look="primary"
              disabled={isBusy || !canRun}
              onClick={() => run("start", "is on.")}
            >
              Start
            </Button>
          )}
          <Button
            icon={RotateCw}
            disabled={isBusy || !canRun}
            onClick={() => run("restart", "was restarted.")}
          >
            Restart
          </Button>
        </div>
      </header>
      {bot.error && !bot.online && (
        <p role="alert" className="mb-6 rounded-md border border-bad/50 px-4 py-3 text-bad">
          {bot.error}
        </p>
      )}
      <Tabs
        base={`/bots/${bot.id}`}
        items={[
          ["", "Player"],
          ["look", "Look"],
          ["setup", "Setup"],
        ]}
      />
      {tab === "look" ? (
        <LookPanel bot={bot} />
      ) : tab === "setup" ? (
        <SetupPanel me={me} bot={bot} others={(subscription?.bots.length ?? 1) - 1} />
      ) : (
        <PlayerPanel bot={bot} />
      )}
    </>
  );
}
