import {
  actions,
  ask,
  bar,
  button,
  card,
  collapsible,
  divider,
  gallery,
  linked,
  message,
  modal,
  pager,
  paginate,
  plain,
  row,
  section,
  select,
  text,
  thumbnail,
} from "@umc/core/ui/kit.js";
import { FILTERS } from "../engine/filters.js";
import { formatClock } from "../sources/track.js";
import { LANGUAGE_NAMES } from "./i18n.js";

const PAGE = 10;

const trackLine = (track, number) =>
  [
    number && `**${number}.**`,
    linked(track.title, track.url, 60),
    track.duration ? `\`${formatClock(track.duration)}\`` : null,
  ]
    .filter(Boolean)
    .join(" ");

const trackOption = (track, value) => ({
  value: String(value),
  label: track.title,
  description:
    [track.artist, track.duration && formatClock(track.duration)].filter(Boolean).join(" · ") ||
    undefined,
});

const requester = (track, t) =>
  track.requestedBy ? t("now.requested", { user: `<@${track.requestedBy}>` }) : t("now.autoplay");

const LOOP_ICON = { off: "loop", track: "loop_one", queue: "loop" };

/** The player: what plays, how far it is, and the controls. */
export function playerView({ player, t, icon, image }) {
  const track = player.current;
  const { upcoming } = player;
  const state = { paused: "now.paused", loading: "now.loading" }[player.status] ?? "now.title";
  const time = track.live
    ? `**${t("now.live")}** · ${formatClock(player.position)}`
    : track.duration
      ? `${bar(player.position / track.duration, 16)}  \`${formatClock(player.position)} / ${formatClock(track.duration)}\``
      : `\`${formatClock(player.position)}\``;

  return message(
    card(
      player.isPaused ? "muted" : "brand",
      section(
        [
          text(`-# ${icon(player.isPaused ? "pause" : "music")} ${t(state)}`),
          text(`### ${linked(track.title, track.url, 120)}`, plain(track.artist, 80)),
          text(`-# ${requester(track, t)}`),
        ],
        thumbnail(track.thumbnail, t("now.cover", { title: track.title })),
      ),
      text(time),
      image && gallery({ url: image }),
      row(
        button({ id: "m:previous", emoji: icon("previous"), disabled: !player.history.length }),
        button({ id: "m:back", label: "10", emoji: icon("backward"), disabled: !track.duration }),
        button({
          id: "m:toggle",
          label: player.isPaused ? t("button.resume") : t("button.pause"),
          emoji: icon(player.isPaused ? "play" : "pause"),
          disabled: player.status === "loading",
        }),
        button({ id: "m:forward", label: "10", emoji: icon("forward"), disabled: !track.duration }),
        button({ id: "m:skip", emoji: icon("next") }),
      ),
      actions(
        [
          button({ id: "m:stop", label: t("button.stop"), emoji: icon("stop") }),
          button({
            id: "m:loop",
            label: t("button.loop", { mode: t(`loop.${player.loop}`) }),
            emoji: icon(LOOP_ICON[player.loop]),
          }),
          button({ id: "m:queue", label: t("button.queue"), emoji: icon("queue") }),
          button({ id: "m:like", label: t("button.like"), emoji: icon("heart") }),
        ],
        [
          {
            label: t("button.group_sound"),
            items: [{ id: "m:sound", label: t("button.sound"), emoji: icon("filters") }],
          },
          {
            label: t("button.group_more"),
            items: [
              { id: "m:shuffle", label: t("button.shuffle"), emoji: icon("shuffle") },
              {
                id: "m:autoplay",
                label: t(player.autoplay ? "button.autoplay_off" : "button.autoplay_on"),
                emoji: icon("autoplay"),
              },
              { id: "m:lyrics", label: t("button.lyrics"), emoji: icon("lyrics") },
              { id: "m:seek", label: t("button.seek"), emoji: icon("clock") },
              { id: "m:leave", label: t("button.leave"), emoji: icon("disconnect"), danger: true },
            ],
          },
        ],
      ),
      collapsible([
        upcoming.length > 0 && {
          label: t("now.up_next"),
          description: t("now.up_next_detail", {
            count: upcoming.length,
            time: formatClock(upcoming.reduce((sum, entry) => sum + entry.duration, 0)),
          }),
          components: [
            text(...upcoming.slice(0, 5).map((entry, index) => trackLine(entry, index + 1))),
          ],
        },
        {
          label: t("now.about"),
          components: [
            text(
              t("now.about_text", {
                volume: player.volume,
                effect: t(`effect.${player.filter}`),
                loop: t(`loop.${player.loop}`),
                autoplay: t(player.autoplay ? "on" : "off"),
              }),
            ),
          ],
        },
      ]),
    ),
  );
}

/** Takes the place of the player when it is done. */
export const finishedView = ({ t, icon, stoppedBy }) =>
  message(
    card(
      "muted",
      text(
        `${icon("success")} **${t("now.finished")}**`,
        stoppedBy ? t("now.stopped", { user: `<@${stoppedBy}>` }) : t("now.finished_hint"),
      ),
    ),
  );

export function addedView({ t, icon, name, tracks, next, position, wait, notes = [] }) {
  const [first] = tracks;
  const title = tracks.length > 1 || name;
  return message(
    card(
      "brand",
      section(
        [
          text(`-# ${icon("add")} ${t(next ? "play.added_next" : "play.added")}`),
          text(
            title
              ? `**${t("play.list_added", { count: tracks.length, name: plain(name, 100) })}**`
              : `**${linked(first.title, first.url, 120)}**`,
            title ? null : plain(first.artist, 80),
          ),
          position ? text(`-# ${t("play.position", { position, wait: formatClock(wait) })}`) : null,
        ],
        thumbnail(first.thumbnail, t("now.cover", { title: first.title })),
      ),
      notes.length > 0 && text(...notes.map((note) => `-# ${note}`)),
    ),
  );
}

export function queueView({ player, t, icon, page = 0 }) {
  const list = paginate(player.upcoming, page, PAGE);
  const start = list.page * PAGE;
  return message(
    card(
      "brand",
      text(
        `## ${icon("queue")} ${t("queue.title")}`,
        player.upcoming.length > 0 &&
          `-# ${t("queue.summary", {
            count: player.upcoming.length,
            time: formatClock(player.remaining),
          })}`,
      ),
      player.current && text(`${icon("music")} ${trackLine(player.current)}`),
      divider(),
      text(
        list.items.length
          ? list.items.map((track, index) => trackLine(track, start + index + 1))
          : t("queue.empty"),
      ),
      select({
        id: "q:item",
        placeholder: t("queue.choose"),
        options: list.items.map((track, index) => ({
          ...trackOption(track, start + index + 1),
          label: `${start + index + 1}. ${track.title}`,
        })),
      }),
      pager({
        ...{ id: "q:page", page: list.page, pages: list.pages },
        labels: {
          previous: t("page.previous"),
          next: t("page.next"),
          page: (current, pages) => t("page.now", { page: current, pages }),
        },
      }),
      player.upcoming.length > 1 &&
        row(
          button({ id: "q:shuffle", label: t("button.shuffle"), emoji: icon("shuffle") }),
          button({ id: "q:clear", label: t("button.clear"), emoji: icon("remove") }),
        ),
    ),
  );
}

/** What to do with one song of the queue. The address makes sure that it is still that song. */
export const queueItemView = ({ track, position, key, t, icon }) =>
  message(
    card(
      "brand",
      section(
        [
          text(`-# ${t("queue.item", { position })}`),
          text(`**${linked(track.title, track.url, 120)}**`, plain(track.artist, 80)),
        ],
        thumbnail(track.thumbnail, t("now.cover", { title: track.title })),
      ),
      row(
        button({
          id: `q:now:${position}:${key}`,
          label: t("button.play_now"),
          emoji: icon("play"),
        }),
        button({
          id: `q:next:${position}:${key}`,
          label: t("button.play_next"),
          emoji: icon("next"),
        }),
        button({
          id: `q:remove:${position}:${key}`,
          label: t("button.remove"),
          emoji: icon("remove"),
          style: "danger",
        }),
      ),
    ),
  );

/** Songs to choose from: search results, favourites or the history. */
export function pickView({ id, title, empty, choose, tracks, t, icon, iconKey, playAll = false }) {
  if (tracks.length === 0) return message(card("muted", text(`${icon(iconKey)} ${empty}`)));
  return message(
    card(
      "brand",
      text(`### ${icon(iconKey)} ${title}`),
      text(tracks.slice(0, 15).map((track, index) => trackLine(track, index + 1))),
      select({
        id: `${id}:pick`,
        placeholder: choose,
        options: tracks.slice(0, 25).map((track, index) => trackOption(track, index)),
        max: 25,
      }),
      playAll && row(button({ id: `${id}:all`, label: t("button.play_all"), emoji: icon("play") })),
    ),
  );
}

export function lyricsView({ lyrics, position, t, icon }) {
  const { synced } = lyrics;
  let body;
  if (synced.length > 0) {
    const current = synced.findLastIndex((line) => line.at <= position + 0.5);
    body = synced.map((line, index) =>
      index === current && line.words
        ? `**› ${plain(line.words)}**`
        : plain(line.words) || "\u200b",
    );
  } else {
    body = lyrics.plain.split("\n").map((line) => plain(line) || "\u200b");
  }
  let shown = "";
  let isCut = false;
  for (const line of body) {
    if (shown.length + line.length > 3_300) {
      isCut = true;
      break;
    }
    shown += `${line}\n`;
  }
  return message(
    card(
      "brand",
      text(`### ${icon("lyrics")} ${plain(lyrics.title, 100)}`, plain(lyrics.artist, 80)),
      text(shown),
      text(`-# ${t("lyrics.source")}${isCut ? ` · ${t("lyrics.more")}` : ""}`),
      synced.length > 0 && row(button({ id: "m:lyrics", emoji: icon("refresh") })),
    ),
  );
}

export const soundModal = ({ player, t }) =>
  modal({
    id: "m:sound",
    title: t("button.sound"),
    fields: [
      ask.text({
        id: "volume",
        label: t("volume.label"),
        hint: t("volume.hint"),
        value: player.volume,
        max: 3,
      }),
      ask.choice({
        id: "effect",
        label: t("effect.label"),
        options: Object.keys(FILTERS).map((name) => ({
          value: name,
          label: t(`effect.${name}`),
          selected: name === player.filter,
        })),
      }),
    ],
  });

export const seekModal = ({ player, t }) =>
  modal({
    id: "m:seek",
    title: t("button.seek"),
    fields: [
      ask.text({
        id: "time",
        label: t("seek.label"),
        hint: t("seek.hint", { duration: formatClock(player.current.duration) }),
        placeholder: formatClock(player.position),
        max: 8,
      }),
    ],
  });

export const settingsModal = ({ settings, locale, t }) =>
  modal({
    id: "s:save",
    title: t("settings.title"),
    fields: [
      ask.choice({
        id: "locale",
        label: t("settings.language"),
        options: Object.entries(LANGUAGE_NAMES).map(([value, label]) => ({
          value,
          label,
          selected: value === locale,
        })),
      }),
      ask.pick({
        id: "dj",
        kind: "role",
        label: t("settings.dj"),
        hint: t("settings.dj_hint"),
        placeholder: t("settings.dj_none"),
        selected: settings.djRoleId,
        required: false,
      }),
      ask.toggle({
        id: "announce",
        label: t("settings.announce"),
        hint: t("settings.announce_hint"),
        value: settings.announce,
      }),
    ],
  });

export function helpView({ groups, prefix, t, icon }) {
  return message(
    card(
      "brand",
      text(`## ${icon("help")} ${t("help.title")}`, t("help.intro")),
      text(`-# ${prefix ? t("help.prefix", { prefix: plain(prefix) }) : t("help.no_prefix")}`),
      collapsible(
        groups.map(({ key, commands }, index) => ({
          label: t(`help.group_${key}`),
          expanded: index === 0,
          components: [
            text(
              commands.map(
                (command) =>
                  `**/${command.name}** ${command.text}${
                    command.words ? `\n-# ${command.words}` : ""
                  }`,
              ),
            ),
          ],
        })),
      ),
    ),
  );
}
