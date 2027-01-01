import type { Bot, PlayerCommand, PlayerState, Song } from "@umc/api/contract";
import {
  ArrowDown,
  ArrowUp,
  ListMusic,
  LogOut,
  Music,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Square,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { api, messageOf } from "../../lib/api";
import { useToast } from "../../ui/toast";
import { useAct, usePlayer } from "../../lib/data";
import { count, formatClock } from "../../lib/format";
import { Button, cn, Empty, IconButton, Loaded, Panel } from "../../ui/basics";
import { Check, Form, read, SelectField, TextField } from "../../ui/forms";

const EFFECTS: Record<string, string> = {
  off: "None",
  bass: "More bass",
  treble: "More treble",
  soft: "Even loudness",
  nightcore: "Faster and higher",
  vaporwave: "Slower and deeper",
  surround: "Moves around you",
  karaoke: "Quieter voice",
};

type Send = (command: PlayerCommand) => Promise<unknown>;

/** The music of one bot, with everything the buttons in Discord can do. */
export function PlayerPanel({ bot }: { bot: Bot }) {
  const query = usePlayer(bot.id);
  const client = useQueryClient();
  const { actAsync } = useAct();
  const say = useToast();
  const send: Send = (command) =>
    actAsync(async () => {
      const result = await api.post<{ player: PlayerState }>(`/bots/${bot.id}/player`, command);
      client.setQueryData(["player", bot.id], result);
      return result;
    });
  const press: Send = (command) =>
    send(command).catch((error: unknown) => say("error", messageOf(error)));
  return (
    <Loaded query={query}>
      {({ player }) =>
        !player || !bot.isInServer ? (
          <Panel>
            <Empty
              icon={Music}
              title={player ? "The bot isn't in your server yet" : "The bot is offline"}
            >
              {player
                ? "Invite it with the button above. Then you can start music from here."
                : "Start it to see what it plays and to control the music from here."}
            </Empty>
          </Panel>
        ) : (
          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
            <div className="space-y-5">
              <NowPlaying player={player} at={query.dataUpdatedAt} send={press} />
              <Sound player={player} send={press} />
            </div>
            <div className="space-y-5">
              <AddSong player={player} send={send} />
              <Queue player={player} send={press} />
            </div>
          </div>
        )
      }
    </Loaded>
  );
}

/** The position runs on between two answers of the server. */
function usePosition({ status, position, current }: PlayerState, at: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (status !== "playing") return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [status]);
  const passed = status === "playing" ? Math.max(0, (now - at) / 1000) : 0;
  return Math.min(position + passed, current?.duration || Infinity);
}

function NowPlaying({ player, at, send }: { player: PlayerState; at: number; send: Send }) {
  const position = usePosition(player, at);
  const [dragged, setDragged] = useState<number | null>(null);
  const { current, status } = player;
  const shown = dragged ?? position;
  const isPaused = status === "paused";
  return (
    <Panel>
      <h2 className="sr-only">Now playing</h2>
      <div className="flex items-center gap-5">
        <Cover song={current} className="size-24 sm:size-32" />
        <div className="min-w-0 flex-1">
          {current ? (
            <>
              <p className="line-clamp-2 text-xl font-semibold tracking-tight text-balance">
                <a href={current.url} target="_blank" rel="noreferrer" className="hover:underline">
                  {current.title}
                </a>
              </p>
              <p className="mt-1 truncate text-muted">{current.artist}</p>
              {(isPaused || status === "loading") && (
                <p className="mt-1 text-sm text-muted">{isPaused ? "Paused" : "Loading…"}</p>
              )}
            </>
          ) : (
            <>
              <p className="text-xl font-semibold tracking-tight">Nothing is playing</p>
              <p className="mt-1 text-muted">Add a song to begin.</p>
            </>
          )}
        </div>
      </div>

      {current && !current.live && current.duration > 0 && (
        <div className="mt-5">
          <input
            type="range"
            className="range"
            style={{ "--at": (shown / current.duration) * 100 } as React.CSSProperties}
            min={0}
            max={current.duration}
            step={1}
            value={Math.floor(shown)}
            aria-label="Position in the song"
            aria-valuetext={`${formatClock(shown)} of ${formatClock(current.duration)}`}
            onChange={(event) => setDragged(event.target.valueAsNumber)}
            onPointerUp={() => seek()}
            onKeyUp={() => seek()}
            onBlur={() => seek()}
          />
          <div className="flex justify-between text-sm text-muted tabular-nums">
            <span>{formatClock(shown)}</span>
            <span>{formatClock(current.duration)}</span>
          </div>
        </div>
      )}
      {current?.live && <p className="mt-5 text-muted">This is a live stream.</p>}

      <div className="mt-4 flex items-center justify-center gap-2">
        <IconButton
          icon={Shuffle}
          label="Shuffle the queue"
          disabled={player.upcomingTotal < 2}
          onClick={() => send({ action: "shuffle" })}
        />
        <IconButton
          icon={SkipBack}
          label="Previous song"
          disabled={!player.canGoBack}
          className="text-text"
          onClick={() => send({ action: "previous" })}
        />
        <IconButton
          icon={isPaused || !current ? Play : Pause}
          label={isPaused || !current ? "Continue" : "Pause"}
          look="primary"
          disabled={!current || status === "loading"}
          className="size-14 rounded-lg [&>svg]:size-6 [&>svg]:fill-current"
          onClick={() => send({ action: "toggle" })}
        />
        <IconButton
          icon={SkipForward}
          label="Next song"
          disabled={!current}
          className="text-text"
          onClick={() => send({ action: "skip" })}
        />
        <RepeatButton player={player} send={send} />
      </div>
      {(current || player.channelId) && (
        <div className="mt-4 flex justify-center gap-1">
          <Button
            look="ghost"
            icon={Square}
            disabled={!current}
            onClick={() => send({ action: "stop" })}
          >
            Stop
          </Button>
          <Button
            look="ghost"
            icon={LogOut}
            disabled={!player.channelId}
            onClick={() => send({ action: "leave" })}
          >
            Leave the channel
          </Button>
        </div>
      )}
    </Panel>
  );

  function seek() {
    if (dragged === null) return;
    void send({ action: "seek", value: dragged }).finally(() => setDragged(null));
  }
}

const REPEAT = {
  off: { next: "queue", label: "Repeat is off. Repeat the queue", icon: Repeat },
  queue: { next: "track", label: "The queue repeats. Repeat this song", icon: Repeat },
  track: { next: "off", label: "This song repeats. Switch repeat off", icon: Repeat1 },
};

function RepeatButton({ player, send }: { player: PlayerState; send: Send }) {
  const { next, label, icon } = REPEAT[player.loop];
  return (
    <IconButton
      icon={icon}
      label={label}
      className={cn(player.loop !== "off" && "text-brand hover:text-brand")}
      onClick={() => send({ action: "loop", value: next })}
    />
  );
}

function Sound({ player, send }: { player: PlayerState; send: Send }) {
  const [dragged, setDragged] = useState<number | null>(null);
  const volume = dragged ?? player.volume;
  const save = () => {
    if (dragged === null) return;
    void send({ action: "volume", value: dragged }).finally(() => setDragged(null));
  };
  return (
    <Panel className="space-y-5">
      <h2 className="sr-only">Sound</h2>
      <div className="flex items-center gap-4">
        <Volume2 className="size-5 shrink-0 text-muted" aria-hidden />
        <input
          type="range"
          className="range"
          style={{ "--at": (volume / 150) * 100 } as React.CSSProperties}
          min={0}
          max={150}
          step={5}
          value={volume}
          aria-label="Volume"
          aria-valuetext={`${volume} percent`}
          onChange={(event) => setDragged(event.target.valueAsNumber)}
          onPointerUp={save}
          onKeyUp={save}
          onBlur={save}
        />
        <span className="w-12 text-end tabular-nums">{volume}%</span>
      </div>
      <div className="grid items-end gap-5 sm:grid-cols-2">
        <SelectField
          label="Sound effect"
          value={player.filter}
          onChange={(event) => send({ action: "filter", value: event.target.value })}
        >
          {Object.entries(EFFECTS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
        <Check
          label="Continue with similar songs"
          hint="When the queue is empty."
          checked={player.autoplay}
          onChange={(event) => send({ action: "autoplay", value: event.target.checked })}
        />
      </div>
    </Panel>
  );
}

function AddSong({ player, send }: { player: PlayerState; send: Send }) {
  const [round, setRound] = useState(0);
  const { channels, channelId } = player;
  return (
    <Panel>
      <h2 className="mb-4 text-lg font-semibold">Add music</h2>
      <Form
        key={round}
        submit="Add to the queue"
        className="space-y-4"
        onSend={async (data) => {
          await send({
            action: "play",
            query: read(data, "query") ?? "",
            channelId: read(data, "channelId") ?? undefined,
          });
          setRound((value) => value + 1);
        }}
      >
        {() => (
          <>
            <TextField
              name="query"
              label="Song, playlist or link"
              placeholder="Fairuz Nassam Alayna"
              hint="YouTube, Spotify, SoundCloud and many other sites."
              required
              maxLength={500}
            />
            <SelectField
              name="channelId"
              label="Voice channel"
              defaultValue={channelId ?? channels.find(({ people }) => people > 0)?.id}
              disabled={channels.length === 0}
              hint={channels.length === 0 ? "The bot can't see any voice channel." : undefined}
            >
              {channels.map(({ id, name, people }) => (
                <option key={id} value={id}>
                  {name}
                  {people > 0 && ` (${count(people, "person", "people")})`}
                </option>
              ))}
            </SelectField>
          </>
        )}
      </Form>
    </Panel>
  );
}

function Queue({ player, send }: { player: PlayerState; send: Send }) {
  const { upcoming, upcomingTotal } = player;
  return (
    <Panel className="px-2 pb-2">
      <div className="mb-2 flex min-h-10 items-center justify-between gap-4 px-3">
        <h2 className="text-lg font-semibold">Next songs</h2>
        {upcomingTotal > 0 && (
          <Button look="ghost" icon={Trash2} onClick={() => send({ action: "clear" })}>
            Empty the queue
          </Button>
        )}
      </div>
      {upcoming.length === 0 ? (
        <Empty icon={ListMusic} title="The queue is empty" />
      ) : (
        <ol className="max-h-[32rem] overflow-y-auto">
          {upcoming.map((song, index) => {
            const at = index + 1;
            return (
              <li
                key={`${song.url}-${index}`}
                className="group flex items-center gap-3 rounded-md px-3 py-1.5 hover:bg-raised focus-within:bg-raised"
              >
                <button
                  type="button"
                  className="relative shrink-0 rounded-sm"
                  aria-label={`Play ${song.title} now`}
                  title="Play now"
                  onClick={() => send({ action: "jump", value: at })}
                >
                  <Cover song={song} className="size-10" />
                  <Play
                    className="absolute inset-0 m-auto size-5 fill-white text-white opacity-0 drop-shadow-[0_0_3px_#000] group-hover:opacity-100 group-focus-within:opacity-100"
                    aria-hidden
                  />
                </button>
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{song.title}</span>
                  <span className="block truncate text-sm text-muted">{song.artist}</span>
                </span>
                <span className="text-sm text-muted tabular-nums">
                  {song.live ? "Live" : formatClock(song.duration)}
                </span>
                <span className="flex">
                  <IconButton
                    icon={ArrowUp}
                    label={`Move ${song.title} up`}
                    disabled={index === 0}
                    className="size-8"
                    onClick={() => send({ action: "move", value: at, to: at - 1 })}
                  />
                  <IconButton
                    icon={ArrowDown}
                    label={`Move ${song.title} down`}
                    disabled={at === upcomingTotal}
                    className="hidden size-8 sm:inline-flex"
                    onClick={() => send({ action: "move", value: at, to: at + 1 })}
                  />
                  <IconButton
                    icon={X}
                    label={`Remove ${song.title}`}
                    className="size-8"
                    onClick={() => send({ action: "remove", value: at })}
                  />
                </span>
              </li>
            );
          })}
        </ol>
      )}
      {upcomingTotal > upcoming.length && (
        <p className="px-3 py-2 text-muted">
          And {count(upcomingTotal - upcoming.length, "more song")}.
        </p>
      )}
    </Panel>
  );
}

function Cover({ song, className }: { song: Song | null; className?: string }) {
  const box = cn("shrink-0 rounded-md bg-raised object-cover", className);
  return song?.thumbnail ? (
    <img src={song.thumbnail} alt="" className={box} loading="lazy" referrerPolicy="no-referrer" />
  ) : (
    <span className={cn(box, "grid place-items-center")} aria-hidden>
      <Music className="size-1/3 text-edge" strokeWidth={1.5} />
    </span>
  );
}
