/** Control of a music bot from outside Discord, for example from the web dashboard. */
import { conflict, invalid } from "@umc/core/utils/errors.js";
import { LOOPS } from "../engine/GuildPlayer.js";
import { FILTERS } from "../engine/filters.js";
import { guard } from "./actions.js";
import { Refusal } from "./Context.js";
import { translator } from "./i18n.js";

const SHOWN = 100;

const songOf = ({ title, artist, url, thumbnail, duration, live }) => ({
  ...{ title, artist, url, thumbnail, duration, live },
});

/** Everything a remote needs to show. */
export function remoteState(bot) {
  const { player } = bot;
  return {
    status: player.status,
    current: player.current ? songOf(player.current) : null,
    position: Math.floor(player.position),
    upcoming: player.upcoming.slice(0, SHOWN).map(songOf),
    upcomingTotal: player.upcoming.length,
    canGoBack: player.history.length > 0,
    volume: player.volume,
    loop: player.loop,
    filter: player.filter,
    autoplay: player.autoplay,
    channelId: bot.channelId ?? null,
    listeners: bot.listeners.length,
    channels: bot.voiceChannels(),
  };
}

const position = (player, value) => {
  const number = Number(value);
  if (!Number.isInteger(number) || !player.upcoming[number - 1]) {
    throw conflict("The queue has changed. Look at it again.");
  }
  return number;
};

const oneOf = (values, value, what) => {
  if (!values.includes(value)) throw invalid(`Choose one of these for the ${what}: ${values}.`);
  return value;
};

const ACTIONS = {
  async play(bot, { query, channelId }, by) {
    const text = String(query ?? "").trim();
    if (!text || text.length > 500) throw invalid("Write the name of a song or a link.");
    const target = channelId || bot.channelId;
    if (!target) throw invalid("Choose a voice channel for the music.");
    if (!bot.voiceChannels().some((channel) => channel.id === target)) {
      throw invalid("That voice channel isn't in the server of this bot.");
    }
    if (bot.isBusy && bot.channelId !== target) {
      throw conflict("People are listening to this bot in another channel.");
    }
    const found = await bot.sources.resolve(text);
    let { tracks } = found;
    if (bot.core.contentGuard.isEnabled) {
      const { allowed, reason } = await guard(bot, tracks);
      if (allowed.length === 0) throw invalid(reason ?? "This song isn't allowed right now.");
      tracks = allowed;
    }
    await bot.join(target);
    bot.player.add(tracks.map((track) => ({ ...track, requestedBy: by })));
  },
  toggle({ player }) {
    if (!player.current) throw conflict("Nothing is playing.");
    if (player.isPaused) player.resume();
    else player.pause();
  },
  skip: ({ player }) => player.skip(),
  previous({ player }) {
    if (!player.previous()) throw conflict("There is no song before this one.");
  },
  stop: (bot, _input, by) => bot.stopPlaying({ by }),
  async leave(bot, _input, by) {
    await bot.stopPlaying({ by });
    await bot.goHome();
  },
  seek({ player }, { value }) {
    if (player.seek(Number(value) || 0) === null) throw conflict("This can't be moved in.");
  },
  volume(bot, { value }) {
    const volume = Number(value);
    if (!Number.isFinite(volume)) throw invalid("The volume is a number from 0 to 150.");
    bot.core.player.updateSettings(bot.id, bot.guildId, { volume: bot.player.setVolume(volume) });
  },
  loop: ({ player }, { value }) => player.setLoop(oneOf(LOOPS, value, "repeat")),
  filter: ({ player }, { value }) =>
    player.setFilter(oneOf(Object.keys(FILTERS), value, "sound effect")),
  autoplay(bot, { value }) {
    bot.player.setAutoplay(value === true);
    bot.core.player.updateSettings(bot.id, bot.guildId, { autoplay: value === true });
  },
  shuffle: ({ player }) => player.shuffle(),
  clear: ({ player }) => player.clear(),
  remove: ({ player }, { value }) => player.remove(position(player, value)),
  jump: ({ player }, { value }) => player.skip(position(player, value)),
  move: ({ player }, { value, to }) =>
    player.move(position(player, value), Math.max(1, Math.min(Number(to), player.upcoming.length))),
};

export const REMOTE_ACTIONS = Object.keys(ACTIONS);

/** @param {{ action: string, value?: unknown, to?: number, query?: string, channelId?: string }} input */
export async function remoteControl(bot, input, by) {
  if (!Object.hasOwn(ACTIONS, input.action)) throw invalid("Unknown action.");
  if (!bot.isReady || !bot.guild) throw conflict("This bot isn't in its server yet. Invite it.");
  try {
    await ACTIONS[input.action](bot, input, by);
  } catch (error) {
    // The words for people in Discord, in English like the dashboard.
    if (error instanceof Refusal) throw conflict(translator("en")(error.key, error.values));
    throw error;
  }
  return remoteState(bot);
}
