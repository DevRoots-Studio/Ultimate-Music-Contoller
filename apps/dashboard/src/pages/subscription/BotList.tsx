import type { Bot, SubscriptionDetails } from "@umc/api/contract";
import { Bot as BotIcon, Pause, Play, Power, SkipForward, UserPlus } from "lucide-react";
import { Link } from "react-router";
import { api } from "../../lib/api";
import { useAct } from "../../lib/data";
import { count } from "../../lib/format";
import { Avatar, Empty, IconButton, OutsideLink, Panel, SoundBars, State } from "../../ui/basics";
import { botState } from "../states";

/** Each bot with what it plays, and the controls people need most. */
export function BotList({ entry }: { entry: SubscriptionDetails }) {
  const free = entry.maxBots - entry.bots.length;
  if (entry.bots.length === 0) {
    return (
      <Panel>
        <Empty icon={BotIcon} title="No bots yet">
          This subscription has room for {count(entry.maxBots, "bot")}. Contact the people you got
          it from.
        </Empty>
      </Panel>
    );
  }
  return (
    <>
      <ul className="space-y-3">
        {entry.bots.map((bot) => (
          <Row key={bot.id} bot={bot} canStart={entry.isRunning} />
        ))}
      </ul>
      {free > 0 && (
        <p className="mt-4 text-muted">{count(free, "place is", "places are")} still free.</p>
      )}
    </>
  );
}

function Row({ bot, canStart }: { bot: Bot; canStart: boolean }) {
  const { act, isBusy } = useAct();
  const { tone, label } = botState(bot);
  const send = (action: string) => act(() => api.post(`/bots/${bot.id}/player`, { action }));
  return (
    <li className="relative flex flex-wrap items-center gap-x-5 gap-y-3 rounded-lg border border-line bg-panel p-4 hover:border-edge">
      <Avatar url={bot.avatarUrl} name={bot.name} className="size-13" />
      <div className="min-w-0 flex-1 basis-40">
        {/* The whole row leads to the bot, and the buttons lie above that link. */}
        <Link
          to={`/bots/${bot.id}`}
          className="text-base font-medium after:absolute after:inset-0 after:rounded-lg after:content-[''] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-brand"
        >
          {bot.name}
        </Link>
        <p>
          <State tone={tone}>{label}</State>
        </p>
      </div>
      {bot.playing && (
        <p className="flex min-w-0 basis-full items-center gap-3 sm:flex-1 sm:basis-52">
          <SoundBars paused={bot.playing.paused} />
          <span className="min-w-0">
            <span className="block truncate">{bot.playing.title}</span>
            <span className="block truncate text-sm text-muted">{bot.playing.artist}</span>
          </span>
        </p>
      )}
      <div className="relative z-10 flex gap-1">
        {bot.playing && (
          <>
            <IconButton
              icon={bot.playing.paused ? Play : Pause}
              label={`${bot.playing.paused ? "Continue" : "Pause"} ${bot.name}`}
              disabled={isBusy}
              onClick={() => send("toggle")}
            />
            <IconButton
              icon={SkipForward}
              label={`Next song on ${bot.name}`}
              disabled={isBusy}
              onClick={() => send("skip")}
            />
          </>
        )}
        {bot.online && !bot.isInServer && (
          <OutsideLink href={bot.inviteUrl} look="primary" icon={UserPlus}>
            Invite
          </OutsideLink>
        )}
        {!bot.online && (
          <IconButton
            icon={Power}
            label={`Start ${bot.name}`}
            busy={isBusy}
            disabled={!canStart}
            onClick={() => act(() => api.post(`/bots/${bot.id}/start`), `${bot.name} is on.`)}
          />
        )}
      </div>
      {bot.error && !bot.online && <p className="basis-full text-sm text-bad">{bot.error}</p>}
    </li>
  );
}
