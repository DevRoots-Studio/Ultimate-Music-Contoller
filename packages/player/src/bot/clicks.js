/** What the buttons, menus and dialogs of the player do. IDs are "area:action:…". */
import { createHash } from "node:crypto";
import { answers } from "@umc/core/ui/kit.js";
import * as actions from "./actions.js";
import { answer } from "./commands.js";
import { Context, Refusal } from "./Context.js";
import { queueItemView, seekModal, soundModal } from "./views.js";

const PRIVATE = { ephemeral: true };

/** Recognises a song without putting its address into a button. */
export const keyOf = (track) =>
  createHash("sha256").update(track.url).digest("base64url").slice(0, 10);

/** Only the player itself changes, so nobody needs a message about it. */
async function quietly(ctx, action) {
  await ctx.acknowledge();
  await action();
  ctx.bot.panel.refresh({ now: true });
}

const PLAYER = {
  toggle: (ctx) => quietly(ctx, () => actions.toggle(ctx)),
  previous: (ctx) => quietly(ctx, () => actions.previous(ctx)),
  back: (ctx) => quietly(ctx, () => actions.seek(ctx, { by: -10 })),
  forward: (ctx) => quietly(ctx, () => actions.seek(ctx, { by: 10 })),
  loop: (ctx) => quietly(ctx, () => actions.setLoop(ctx)),
  shuffle: (ctx) => quietly(ctx, () => actions.shuffle(ctx)),
  stop: (ctx) => quietly(ctx, () => actions.stop(ctx)),
  leave: (ctx) => quietly(ctx, () => actions.leave(ctx)),
  skip: async (ctx) => answer(ctx, await actions.skip(ctx), PRIVATE),
  autoplay: async (ctx) => answer(ctx, await actions.toggleAutoplay(ctx), PRIVATE),
  like: async (ctx) => answer(ctx, await actions.like(ctx), PRIVATE),
  queue: (ctx) => ctx.reply(actions.queue(ctx), PRIVATE),
  async lyrics(ctx) {
    await ctx.defer(PRIVATE);
    await ctx.reply(await actions.lyrics(ctx));
  },
  async sound(ctx) {
    ctx.requireVoice({ playing: true });
    ctx.requireControl();
    if (!ctx.interaction.isModalSubmit()) {
      await ctx.interaction.showModal(soundModal(ctx));
      return;
    }
    const { volume, effect } = answers(ctx.interaction);
    const level = Number(volume);
    const isLevel = /^\d{1,3}$/.test(volume ?? "") && level <= 150;
    if (isLevel && level !== ctx.player.volume) await actions.setVolume(ctx, level);
    await answer(ctx, await actions.setEffect(ctx, effect), PRIVATE);
    if (!isLevel) await ctx.say("volume.hint", {}, { tone: "warning", ...PRIVATE });
  },
  async seek(ctx) {
    ctx.requireVoice({ playing: true });
    if (!ctx.player.current.duration) throw new Refusal("error.not_seekable");
    if (!ctx.interaction.isModalSubmit()) {
      await ctx.interaction.showModal(seekModal(ctx));
      return;
    }
    const { time } = answers(ctx.interaction);
    await answer(ctx, await actions.seek(ctx, { to: time }), PRIVATE);
  },
};

/** Finds a song that may have moved since the list was shown. */
function locate(ctx, position, key) {
  const { upcoming } = ctx.player;
  const expected = upcoming[position - 1];
  if (expected && keyOf(expected) === key) return position;
  const index = upcoming.findIndex((track) => keyOf(track) === key);
  if (index < 0) throw new Refusal("error.expired_view");
  return index + 1;
}

const QUEUE = {
  page: (ctx, page) => ctx.interaction.update(actions.queue(ctx, page)),
  async shuffle(ctx) {
    await actions.shuffle(ctx);
    await ctx.interaction.update(actions.queue(ctx));
  },
  async clear(ctx) {
    await actions.clear(ctx);
    await ctx.interaction.update(actions.queue(ctx));
  },
  async item(ctx) {
    const position = Number(ctx.interaction.values[0]);
    const track = ctx.player.upcoming[position - 1];
    if (!track) throw new Refusal("error.expired_view");
    await ctx.reply(
      queueItemView({ track, position, key: keyOf(track), t: ctx.t, icon: ctx.icon }),
      PRIVATE,
    );
  },
  now: async (ctx, position, key) =>
    answer(ctx, await actions.jump(ctx, locate(ctx, Number(position), key)), PRIVATE),
  next: async (ctx, position, key) =>
    answer(ctx, await actions.move(ctx, locate(ctx, Number(position), key), 1), PRIVATE),
  remove: async (ctx, position, key) =>
    answer(ctx, await actions.remove(ctx, locate(ctx, Number(position), key)), PRIVATE),
};

const SETTINGS = {
  async save(ctx) {
    if (!ctx.canManage) throw new Refusal("error.manage_only");
    const { locale, dj, announce } = answers(ctx.interaction);
    ctx.bot.fleet.updateSettings(ctx.bot, { locale, djRoleId: dj, announce });
    // In the language that was just chosen.
    await new Context(ctx.bot, { interaction: ctx.interaction }).say("settings.saved", {}, PRIVATE);
  },
};

const LISTS = {
  async pick(ctx, tracks) {
    await actions.playTracks(
      ctx,
      ctx.interaction.values.map((index) => tracks[Number(index)]).filter(Boolean),
    );
  },
  all: (ctx, tracks) => actions.playTracks(ctx, tracks),
};

/** @returns {Promise<boolean>} whether the ID belongs to the music bots */
export async function handleClick(ctx) {
  const [area, action, ...rest] = ctx.interaction.customId.split(":");
  const table = { m: PLAYER, q: QUEUE, s: SETTINGS }[area];
  if (table) {
    if (!Object.hasOwn(table, action)) return false;
    await table[action](ctx, ...rest);
    return true;
  }
  if (area.startsWith("list-") && Object.hasOwn(LISTS, action)) {
    const tracks = ctx.bot.recall(area);
    if (!tracks) throw new Refusal("error.expired_view");
    await ctx.defer();
    await LISTS[action](ctx, tracks);
    return true;
  }
  return false;
}
