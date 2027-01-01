import { ApplicationCommandOptionType as Option } from "discord.js";
import { MAX_QUEUE } from "../engine/GuildPlayer.js";
import { FILTERS } from "../engine/filters.js";
import * as actions from "./actions.js";
import { Refusal } from "./Context.js";
import { LANGUAGES } from "./i18n.js";
import { helpView, pickView, settingsModal } from "./views.js";

const LOOP_WORDS = {
  off: "off",
  track: "track",
  song: "track",
  one: "track",
  queue: "queue",
  all: "queue",
};

/** Shows the result of an action, which is a text key or a key with values. */
export function answer(ctx, result, options) {
  const [key, values] = [result].flat();
  return ctx.say(key, values, options);
}

const position = (name, description) => ({
  type: Option.Integer,
  name,
  description,
  required: true,
  min_value: 1,
  max_value: MAX_QUEUE,
});

/**
 * All commands. `words` start a command in chat; `bare` words do so even in subscriptions without
 * a prefix, where every message is a possible command, so only the words that always worked are.
 * The last option takes the rest of the message when it has `rest`.
 */
export const COMMANDS = [
  {
    name: "play",
    group: "play",
    bare: ["play", "p", "شغل"],
    description: "Play a song, a playlist or a link",
    ar: "شغّل مقطعاً أو قائمة أو رابطاً",
    options: [
      {
        type: Option.String,
        name: "query",
        description: "A name, or a link from YouTube, Spotify, SoundCloud and others",
        required: true,
        max_length: 500,
        autocomplete: true,
        rest: true,
      },
      {
        type: Option.Boolean,
        name: "next",
        description: "Play it after the current song instead of at the end",
      },
    ],
    run: (ctx, { query, next }) => actions.play(ctx, query, { next: Boolean(next) }),
  },
  {
    name: "search",
    group: "play",
    words: ["search", "بحث"],
    description: "Choose from search results",
    ar: "اختر من نتائج البحث",
    options: [
      {
        type: Option.String,
        name: "query",
        description: "What to look for",
        required: true,
        max_length: 200,
        rest: true,
      },
    ],
    async run(ctx, { query }) {
      await ctx.defer();
      const tracks = await ctx.bot.sources.search(query, 10);
      await ctx.reply(
        pickView({
          id: ctx.bot.remember(tracks),
          title: ctx.t("search.title", { query: query.slice(0, 80) }),
          empty: ctx.t("history.empty"),
          choose: ctx.t("search.choose"),
          tracks,
          t: ctx.t,
          icon: ctx.icon,
          iconKey: "search",
        }),
      );
    },
  },
  {
    name: "favorites",
    group: "play",
    words: ["favorites", "fav", "المفضلة"],
    description: "Your saved songs",
    ar: "مقاطعك المحفوظة",
    async run(ctx) {
      const tracks = ctx.bot.core.player
        .listFavorites(ctx.user.id)
        .map((entry) => ({ ...entry, artist: "", thumbnail: null, live: false }));
      await ctx.reply(
        pickView({
          id: ctx.bot.remember(tracks),
          title: ctx.t("favorites.title"),
          empty: ctx.t("favorites.empty"),
          choose: ctx.t("favorites.choose"),
          tracks,
          t: ctx.t,
          icon: ctx.icon,
          iconKey: "heart",
          playAll: tracks.length > 1,
        }),
        { ephemeral: true },
      );
    },
  },
  {
    name: "history",
    group: "play",
    words: ["history", "السجل"],
    description: "Songs that played here recently",
    ar: "ما شُغّل هنا مؤخراً",
    async run(ctx) {
      const seen = new Set();
      const tracks = ctx.bot.core.player
        .listHistory(ctx.guild.id, 60)
        .filter(({ url }) => !seen.has(url) && seen.add(url))
        .slice(0, 25)
        .map((entry) => ({ ...entry, artist: "", thumbnail: null, live: false }));
      await ctx.reply(
        pickView({
          id: ctx.bot.remember(tracks),
          title: ctx.t("history.title"),
          empty: ctx.t("history.empty"),
          choose: ctx.t("history.choose"),
          tracks,
          t: ctx.t,
          icon: ctx.icon,
          iconKey: "history",
        }),
        { ephemeral: true },
      );
    },
  },
  {
    name: "nowplaying",
    group: "control",
    bare: ["nowplaying", "np", "الان", "حاليا", "هسا"],
    description: "Show the player with its buttons",
    ar: "اعرض المشغّل وأزراره",
    async run(ctx) {
      if (!ctx.player.isActive) throw new Refusal("error.nothing_playing");
      ctx.bot.panel.adopt(await ctx.reply(ctx.bot.panel.view()));
    },
  },
  {
    name: "pause",
    group: "control",
    bare: ["pause", "وقف"],
    description: "Pause the song",
    ar: "أوقف المقطع مؤقتاً",
    async run(ctx) {
      if (!ctx.player.isPaused) await actions.toggle(ctx);
      await answer(ctx, "done.paused");
    },
  },
  {
    name: "resume",
    group: "control",
    bare: ["resume", "unpause", "استئناف", "استمر", "كمل"],
    description: "Continue the song",
    ar: "تابع المقطع",
    async run(ctx) {
      ctx.requireVoice({ playing: true });
      if (ctx.player.isPaused) await actions.toggle(ctx);
      await answer(ctx, "done.resumed");
    },
  },
  {
    name: "skip",
    group: "control",
    bare: ["skip", "s", "next", "تخطي"],
    description: "Go to the next song, or vote for it",
    ar: "انتقل إلى التالي أو صوّت له",
    run: async (ctx) => answer(ctx, await actions.skip(ctx)),
  },
  {
    name: "previous",
    group: "control",
    words: ["previous", "back", "السابق"],
    description: "Go back to the last song",
    ar: "ارجع إلى المقطع السابق",
    async run(ctx) {
      await actions.previous(ctx);
      await answer(ctx, "done.resumed");
    },
  },
  {
    name: "stop",
    group: "control",
    bare: ["stop", "dc", "disconnect", "توقف", "انهي", "مسح"],
    description: "Stop the music and empty the queue",
    ar: "أوقف الموسيقى وأفرغ القائمة",
    run: async (ctx) => answer(ctx, await actions.stop(ctx)),
  },
  {
    name: "seek",
    group: "control",
    words: ["seek", "انتقل"],
    description: "Jump to a time in the song",
    ar: "انتقل إلى وقت في المقطع",
    options: [
      {
        type: Option.String,
        name: "time",
        description: "For example 1:30",
        required: true,
        max_length: 8,
      },
    ],
    run: async (ctx, { time }) => answer(ctx, await actions.seek(ctx, { to: time })),
  },
  {
    name: "volume",
    group: "control",
    bare: ["volume", "v", "vol", "صوت", "ص"],
    description: "Show or change the volume",
    ar: "اعرض مستوى الصوت أو غيّره",
    options: [
      {
        type: Option.Integer,
        name: "percent",
        description: "0 to 150",
        min_value: 0,
        max_value: 150,
      },
    ],
    run: async (ctx, { percent }) =>
      answer(
        ctx,
        percent === undefined
          ? ["volume.now", { volume: ctx.player.volume }]
          : await actions.setVolume(ctx, percent),
      ),
  },
  {
    name: "loop",
    group: "control",
    bare: ["loop", "repeat", "lp", "تكرار", "عيد", "كرر"],
    description: "Repeat the song or the queue",
    ar: "كرّر المقطع أو القائمة",
    options: [
      {
        type: Option.String,
        name: "mode",
        description: "What to repeat",
        choices: [
          { name: "Nothing", value: "off" },
          { name: "This song", value: "track" },
          { name: "The queue", value: "queue" },
        ],
        read: (word) => LOOP_WORDS[word.toLowerCase()],
      },
    ],
    run: async (ctx, { mode }) => answer(ctx, await actions.setLoop(ctx, mode)),
  },
  {
    name: "autoplay",
    group: "control",
    bare: ["autoplay", "ap", "auto", "تلقائي"],
    description: "Choose similar songs when the queue ends",
    ar: "اختيار مقاطع مشابهة عند انتهاء القائمة",
    run: async (ctx) => answer(ctx, await actions.toggleAutoplay(ctx)),
  },
  {
    name: "effect",
    group: "control",
    words: ["effect", "filter", "مؤثر"],
    description: "Change how the music sounds",
    ar: "غيّر طابع الصوت",
    options: [
      {
        type: Option.String,
        name: "name",
        description: "The effect",
        required: true,
        choices: Object.keys(FILTERS).map((value) => ({
          name: LANGUAGES.en[`effect.${value}`],
          value,
        })),
        read: (word) =>
          Object.hasOwn(FILTERS, word.toLowerCase()) ? word.toLowerCase() : undefined,
      },
    ],
    run: async (ctx, { name }) => answer(ctx, await actions.setEffect(ctx, name)),
  },
  {
    name: "lyrics",
    group: "control",
    words: ["lyrics", "كلمات"],
    description: "Show the words of the song",
    ar: "اعرض كلمات المقطع",
    async run(ctx) {
      await ctx.defer();
      await ctx.reply(await actions.lyrics(ctx));
    },
  },
  {
    name: "queue",
    group: "queue",
    bare: ["queue", "q", "list", "القائمة", "معلومات"],
    description: "Show what comes next",
    ar: "اعرض ما هو قادم",
    run: async (ctx) => ctx.reply(actions.queue(ctx)),
  },
  {
    name: "shuffle",
    group: "queue",
    bare: ["shuffle", "mix", "عشوائي"],
    description: "Mix the order of the queue",
    ar: "اخلط ترتيب القائمة",
    run: async (ctx) => answer(ctx, await actions.shuffle(ctx)),
  },
  {
    name: "remove",
    group: "queue",
    words: ["remove", "حذف"],
    description: "Take a song out of the queue",
    ar: "احذف مقطعاً من القائمة",
    options: [position("number", "Its number in the queue")],
    run: async (ctx, { number }) => answer(ctx, await actions.remove(ctx, number)),
  },
  {
    name: "move",
    group: "queue",
    words: ["move", "نقل"],
    description: "Put a song at another place in the queue",
    ar: "انقل مقطعاً إلى مكان آخر",
    options: [position("from", "Its number now"), position("to", "Its new number")],
    run: async (ctx, { from, to }) => answer(ctx, await actions.move(ctx, from, to)),
  },
  {
    name: "jump",
    group: "queue",
    words: ["jump", "اقفز"],
    description: "Skip ahead to a song in the queue",
    ar: "تخطَّ حتى مقطع في القائمة",
    options: [position("number", "Its number in the queue")],
    run: async (ctx, { number }) => answer(ctx, await actions.jump(ctx, number)),
  },
  {
    name: "clear",
    group: "queue",
    words: ["clear", "افراغ"],
    description: "Empty the queue but keep the current song",
    ar: "أفرغ القائمة وأبقِ المقطع الحالي",
    run: async (ctx) => answer(ctx, await actions.clear(ctx)),
  },
  {
    name: "come",
    group: "more",
    bare: ["come", "join", "تعال"],
    description: "Bring a free bot to your channel",
    ar: "أحضر بوتاً متاحاً إلى قناتك",
    async run(ctx) {
      const channel = ctx.voiceChannel;
      if (!channel) throw new Refusal("error.join_first");
      const here = ctx.bot.fleet.inChannel(ctx.guild.id, channel.id);
      if (here) return ctx.say("done.already_here", { bot: `<@${here.id}>` }, { tone: "info" });
      const bot = ctx.bot.isBusy ? ctx.bot.fleet.findFree(ctx.bot, channel) : ctx.bot;
      if (!bot) throw new Refusal("error.all_busy");
      await ctx.defer();
      await bot.join(channel.id, { textChannelId: ctx.channel.id });
      return ctx.say("done.joined", { bot: `<@${bot.id}>`, channel: `<#${channel.id}>` });
    },
  },
  {
    name: "leave",
    group: "more",
    bare: ["leave", "اطلع"],
    description: "Send the bot away",
    ar: "أخرج البوت من القناة",
    run: async (ctx) => answer(ctx, await actions.leave(ctx)),
  },
  {
    name: "settings",
    group: "more",
    description: "Language, DJ role and messages",
    ar: "اللغة ورتبة الدي جي والرسائل",
    async run(ctx) {
      if (!ctx.canManage) throw new Refusal("error.manage_only");
      await ctx.interaction.showModal(
        settingsModal({ settings: ctx.settings, locale: ctx.locale, t: ctx.t }),
      );
    },
  },
  {
    name: "help",
    group: "more",
    words: ["help", "مساعدة"],
    description: "How to use the music bots",
    ar: "طريقة استخدام بوتات الموسيقى",
    async run(ctx) {
      const { prefix } = ctx.bot.subscription;
      const groups = ["play", "control", "queue", "more"].map((key) => ({
        key,
        commands: COMMANDS.filter((command) => command.group === key).map((command) => ({
          name: command.name,
          text: ctx.locale === "ar" ? command.ar : command.description,
          words: wordsOf(command)
            .filter((word) => word !== command.name && (prefix || command.bare))
            .map((word) => `\`${prefix}${word}\``)
            .join(" "),
        })),
      }));
      await ctx.reply(helpView({ groups, prefix, t: ctx.t, icon: ctx.icon }), { ephemeral: true });
    },
  },
  {
    name: "ping",
    group: "more",
    bare: ["ping"],
    description: "See how fast Discord answers",
    ar: "سرعة رد ديسكورد",
    run: (ctx) =>
      ctx.say(
        "ping.text",
        { gateway: Math.max(0, Math.round(ctx.bot.client.ws.ping)) },
        { tone: "info", ephemeral: true },
      ),
  },
];

const wordsOf = (command) => command.bare ?? command.words ?? [];

const BY_NAME = new Map(COMMANDS.map((command) => [command.name, command]));
const BY_WORD = new Map(
  COMMANDS.flatMap((command) => wordsOf(command).map((word) => [word, command])),
);

export const findCommand = (name) => BY_NAME.get(name);

/**
 * Reads a chat message as a command.
 * @param {string} content
 * @param {{ prefix: string, botId: string }} options
 * @returns {{ command: object, options: object, usage: string | null } | null}
 *   `usage` is set when the command is right but its options aren't
 */
export function parseMessage(content, { prefix, botId }) {
  const mention = new RegExp(`^<@!?${botId}>\\s*`).exec(content);
  const start = mention ? mention[0] : prefix;
  if (!content.startsWith(start)) return null;
  const isBare = start === "";
  const [word = "", ...words] = content.slice(start.length).trim().split(/\s+/);
  const command = BY_WORD.get(word.toLowerCase());
  if (!command || (isBare && !command.bare)) return null;

  const read = readOptions(command, words);
  // In a chat without a prefix "stop it" is a sentence and not a command.
  if (!read && isBare && words.length > 0) return null;
  const usage = [
    `${prefix}${word}`,
    ...(command.options ?? [])
      .filter((option) => option.type !== Option.Boolean)
      .map((option) => (option.required ? `<${option.name}>` : `[${option.name}]`)),
  ].join(" ");
  return { command, options: read ?? {}, usage: read ? null : usage };
}

/** @returns {object | null} null when the words don't fit the options */
function readOptions(command, words) {
  const left = [...words];
  const values = {};
  for (const option of command.options ?? []) {
    if (option.type === Option.Boolean) continue;
    if (option.rest) {
      values[option.name] = left.splice(0).join(" ") || undefined;
    } else {
      const word = left.shift();
      if (word !== undefined) {
        const value = readWord(option, word);
        if (value === undefined) return null;
        values[option.name] = value;
      }
    }
    if (option.required && values[option.name] === undefined) return null;
  }
  return left.length > 0 ? null : values;
}

function readWord(option, word) {
  if (option.read) return option.read(word);
  if (option.type !== Option.Integer) return word;
  const value = /^\d{1,4}%?$/.test(word) ? Number.parseInt(word, 10) : Number.NaN;
  const fits = value >= option.min_value && value <= option.max_value;
  return fits ? value : undefined;
}

/** The commands as Discord wants them. */
export const slashCommands = () =>
  COMMANDS.map(({ name, description, options = [] }) => ({
    name,
    description,
    contexts: [0],
    integration_types: [0],
    options: options.map(({ rest: _rest, read: _read, ...option }) => option),
  }));
