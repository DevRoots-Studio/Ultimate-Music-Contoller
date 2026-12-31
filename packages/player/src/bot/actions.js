/** What people can do with the music, the same for commands and buttons. */
import { invalid } from "@umc/core/utils/errors.js";
import logger from "@umc/core/utils/logger.js";
import { MAX_QUEUE } from "../engine/GuildPlayer.js";
import { findLyrics } from "../sources/lyrics.js";
import { formatClock, parseClock } from "../sources/track.js";
import { Refusal } from "./Context.js";
import { addedView, lyricsView, queueView } from "./views.js";
import { plain } from "@umc/core/ui/kit.js";

/** A model checks each song, so a long list would take minutes. */
const MAX_GUARDED = 100;

/** Finds songs and queues them, with this bot or with a free one in the same server. */
export async function play(ctx, query, { next = false } = {}) {
  requireListener(ctx);
  await ctx.defer();
  const { name, tracks } = await ctx.bot.sources.resolve(query);
  return playTracks(ctx, tracks, { name, next });
}

function requireListener(ctx) {
  if (!ctx.voiceChannel) throw new Refusal("error.join_first");
}

export async function playTracks(ctx, found, { name = null, next = false } = {}) {
  requireListener(ctx);
  const channel = ctx.voiceChannel;
  const { bot, t } = ctx;
  const notes = [];

  let tracks = found.map((track) => ({ ...track, requestedBy: ctx.user.id }));
  if (bot.core.contentGuard.isEnabled) {
    const { allowed, refused, reason } = await guard(bot, tracks);
    if (allowed.length === 0) {
      throw invalid(t("play.refused", { reason: reason ? plain(reason) : t("play.guard_reason") }));
    }
    if (refused > 0) notes.push(t("play.guarded", { count: refused }));
    tracks = allowed;
  }

  const other = bot.isBusy && bot.channelId !== channel.id ? bot.fleet.findFree(bot, channel) : bot;
  if (!other) throw new Refusal("error.all_busy");
  const { player } = other;
  await other.join(channel.id, { textChannelId: ctx.channel.id });

  const wasActive = player.isActive;
  const wait = player.remaining;
  const position = next ? 1 : player.upcoming.length + 1;
  // Adding starts the first song at once, so the answer has to be on its way before.
  const answer = addedView({
    ...{ t, icon: ctx.icon, name, tracks, next: next && wasActive },
    position: wasActive ? position : 0,
    wait: next ? player.current?.duration - player.position : wait,
    notes: [
      ...notes,
      ...(other === bot
        ? []
        : [t("play.sent_other", { bot: `<@${other.id}>`, channel: `<#${channel.id}>` })]),
    ],
  });
  if (player.upcoming.length >= MAX_QUEUE) {
    throw new Refusal("error.queue_full", { count: MAX_QUEUE });
  }
  const reply = await ctx.reply(answer);
  if (!wasActive && other === bot && ctx.settings.announce) other.panel.adopt(reply);
  const added = player.add(tracks, { next });
  if (added < tracks.length) {
    await ctx.say("play.dropped", { count: tracks.length - added }, { tone: "warning" });
  }
  bot.core.audit.relay({
    category: "uses",
    action: "Song requested",
    userId: ctx.user.id,
    botId: other.id,
    guildId: ctx.guild.id,
    details: { title: name ?? tracks[0].title, songs: tracks.length },
  });
}

/** Leaves out what the content guard doesn't allow. */
export async function guard(bot, tracks) {
  const checked = tracks.slice(0, MAX_GUARDED);
  const answers = await bot.core.contentGuard.checkAll(checked);
  const allowed = checked.filter((_, index) => answers[index].allowed);
  return {
    allowed,
    refused: tracks.length - allowed.length,
    reason: answers.find((answer) => !answer.allowed)?.reason,
  };
}

export async function toggle(ctx) {
  ctx.requireVoice({ playing: true });
  ctx.requireControl();
  if (ctx.player.isPaused) {
    ctx.player.resume();
    return "done.resumed";
  }
  ctx.player.pause();
  return "done.paused";
}

/** Without the right to skip, a click is a vote. Half of the listeners are enough. */
export async function skip(ctx) {
  ctx.requireVoice({ playing: true });
  const { player, bot } = ctx;
  const { current } = player;
  if (!ctx.canControl && current.requestedBy !== ctx.user.id) {
    const needed = Math.ceil(bot.listeners.length / 2);
    const present = new Set(bot.listeners.map((member) => member.id));
    bot.votes.add(ctx.user.id);
    const count = [...bot.votes].filter((id) => present.has(id)).length;
    if (count < needed) return ["vote.count", { count, needed }];
  }
  player.skip();
  return ["done.skipped", { title: plain(current.title, 100) }];
}

export async function previous(ctx) {
  ctx.requireVoice();
  ctx.requireControl();
  if (!ctx.player.previous()) throw new Refusal("error.no_previous");
}

export async function stop(ctx) {
  ctx.requireVoice({ playing: true });
  ctx.requireControl();
  await ctx.bot.stopPlaying({ by: ctx.user.id });
  return "done.stopped";
}

export async function leave(ctx) {
  ctx.requireVoice();
  ctx.requireControl();
  await ctx.bot.stopPlaying({ by: ctx.user.id });
  await ctx.bot.goHome();
  return "done.left";
}

/** Moves inside the song: by an offset or to a time. */
export async function seek(ctx, { by = null, to = null }) {
  ctx.requireVoice({ playing: true });
  ctx.requireControl();
  const target = by === null ? parseClock(to) : ctx.player.position + by;
  if (target === null) throw new Refusal("error.bad_time");
  const reached = ctx.player.seek(target);
  if (reached === null) throw new Refusal("error.not_seekable");
  return ["done.sought", { time: formatClock(reached) }];
}

export async function setVolume(ctx, volume) {
  ctx.requireVoice({ playing: true });
  ctx.requireControl();
  const applied = ctx.player.setVolume(volume);
  ctx.bot.core.player.updateSettings(ctx.bot.id, ctx.guild.id, { volume: applied });
  return ["volume.set", { volume: applied }];
}

export async function setEffect(ctx, effect) {
  ctx.requireVoice({ playing: true });
  ctx.requireControl();
  if (effect !== ctx.player.filter) ctx.player.setFilter(effect);
  return ["effect.set", { effect: ctx.t(`effect.${effect}`) }];
}

const NEXT_LOOP = { off: "track", track: "queue", queue: "off" };

export async function setLoop(ctx, mode = null) {
  ctx.requireVoice({ playing: true });
  ctx.requireControl();
  ctx.player.setLoop(mode ?? NEXT_LOOP[ctx.player.loop]);
  return ["loop.set", { mode: ctx.t(`loop.${ctx.player.loop}`) }];
}

export async function toggleAutoplay(ctx) {
  ctx.requireVoice();
  ctx.requireControl();
  const enabled = !ctx.player.autoplay;
  ctx.player.setAutoplay(enabled);
  ctx.bot.core.player.updateSettings(ctx.bot.id, ctx.guild.id, { autoplay: enabled });
  return enabled ? "autoplay.on" : "autoplay.off";
}

export async function shuffle(ctx) {
  ctx.requireVoice({ playing: true });
  ctx.requireControl();
  ctx.player.shuffle();
  return ["done.shuffled", { count: ctx.player.upcoming.length }];
}

export async function clear(ctx) {
  ctx.requireVoice({ playing: true });
  ctx.requireControl();
  return ["done.cleared", { count: ctx.player.clear() }];
}

export async function remove(ctx, position) {
  ctx.requireVoice({ playing: true });
  const track = ctx.player.upcoming[position - 1];
  // Everyone may take back their own song.
  if (track?.requestedBy !== ctx.user.id) ctx.requireControl();
  if (!ctx.player.remove(position)) throw new Refusal("error.bad_position");
  return ["done.removed", { title: plain(track.title, 100) }];
}

export async function move(ctx, from, to) {
  ctx.requireVoice({ playing: true });
  ctx.requireControl();
  const target = Math.min(Math.max(1, to), ctx.player.upcoming.length);
  const track = ctx.player.move(from, target);
  if (!track) throw new Refusal("error.bad_position");
  return ["done.moved", { title: plain(track.title, 100), position: target }];
}

export async function jump(ctx, position) {
  ctx.requireVoice({ playing: true });
  ctx.requireControl();
  if (!ctx.player.upcoming[position - 1]) throw new Refusal("error.bad_position");
  const { title } = ctx.player.current;
  ctx.player.skip(position);
  return ["done.skipped", { title: plain(title, 100) }];
}

export async function like(ctx) {
  const track = ctx.player.current;
  if (!track) throw new Refusal("error.nothing_playing");
  const result = ctx.bot.core.player.toggleFavorite(ctx.user.id, track);
  if (result === "full") throw new Refusal("done.favorites_full");
  return [result === "added" ? "done.saved" : "done.unsaved", { title: plain(track.title, 100) }];
}

export async function lyrics(ctx) {
  const track = ctx.player.current;
  if (!track) throw new Refusal("error.nothing_playing");
  let found = null;
  try {
    found = await findLyrics(track);
  } catch (error) {
    logger.warn(`Lyrics: ${error.message}`, `Bot ${ctx.bot.id}`);
  }
  if (!found) throw new Refusal("lyrics.none");
  return lyricsView({
    lyrics: found,
    position: ctx.player.position,
    t: ctx.t,
    icon: ctx.icon,
  });
}

export function queue(ctx, page = 0) {
  if (!ctx.player.isActive) throw new Refusal("error.nothing_playing");
  return queueView({ player: ctx.player, t: ctx.t, icon: ctx.icon, page });
}
