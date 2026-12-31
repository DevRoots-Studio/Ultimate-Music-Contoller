/** One music bot: whether it runs, how it looks and where it waits. */
import { ChannelType } from "discord.js";
import {
  actions,
  ask,
  button,
  card,
  collapsible,
  linkButton,
  message,
  plain,
  row,
  section,
  text,
  thumbnail,
} from "@umc/core/ui/kit.js";
import { invalid } from "@umc/core/utils/errors.js";
import { withFailures } from "../Request.js";
import { confirmed } from "../router.js";
import { back, showSubscription } from "./dashboard.js";
import { botState, serverName } from "./shared.js";

const LOOK = {
  name: { label: "Name", fields: ["name"] },
  picture: { label: "Picture", fields: ["avatarUrl"] },
  banner: { label: "Banner", fields: ["bannerUrl"] },
  status: { label: "Status and activity", fields: ["statusText", "activity", "activityType"] },
  player: { label: "Picture in the player", fields: ["controlPanelImageUrl"] },
};
const STATUS = { ONLINE: "Online", IDLE: "Idle", DND: "Do not disturb", INVISIBLE: "Invisible" };
const ACTIVITY = {
  LISTENING: "Listening to",
  PLAYING: "Playing",
  WATCHING: "Watching",
  COMPETING: "Competing in",
  CUSTOM: "Only the text",
};

export async function showBot(request, target, note) {
  const { core, icon } = request;
  const bot = await core.bots.describe(target.botId);
  const { botId, runtime } = bot;
  const profile = bot.profile ?? {};
  const subscription = core.subscriptions.get(bot.subscriptionId);
  const canRun = core.subscriptions.isRunning(subscription);
  const state = botState(bot);
  const activity = profile.activity
    ? `${ACTIVITY[profile.activityType ?? "PLAYING"]}: ${plain(profile.activity, 100)}`
    : "the song that plays";

  await request.show(
    message([
      card(
        bot.online ? "brand" : "muted",
        section(
          [
            text(`-# ${serverName(request, subscription, [bot])} · bot ${bot.slot}`),
            text(`## ${plain(bot.name, 60)}`),
            text(`${state.sign} ${state.label}`),
          ],
          thumbnail(bot.avatarUrl, `Picture of ${bot.name}`),
        ),
        runtime?.online &&
          runtime.messageContent === false &&
          text(
            `${icon("warning")} Commands in chat don't work for this bot. Switch on “Message Content Intent” in Discord's developer portal, then restart it.`,
          ),
        text(
          `**Waits in:** ${profile.permChannelId ? `<#${profile.permChannelId}>` : "no channel, it leaves when the music ends"}`,
          `**Shows:** ${activity}`,
        ),
        row(
          bot.online || bot.desiredState !== "stopped"
            ? button({ id: `bot.stop:${botId}`, label: "Stop", emoji: icon("stop") })
            : button({
                id: `bot.start:${botId}`,
                label: "Start",
                emoji: icon("play"),
                style: "success",
                disabled: !canRun,
              }),
          button({
            id: `bot.restart:${botId}`,
            label: "Restart",
            emoji: icon("refresh"),
            disabled: !canRun,
          }),
          linkButton({ url: bot.inviteUrl, label: "Invite", emoji: icon("link") }),
        ),
        actions(
          [
            button({
              id: `bot.look:${botId}`,
              label: "Change look",
              emoji: icon("picture"),
              style: "primary",
            }),
            button({
              id: `bot.behaviour:${botId}`,
              label: "Status and channel",
              emoji: icon("edit"),
            }),
            button({ id: `bot.copy:${botId}`, label: "Copy to all bots", emoji: icon("bot") }),
          ],
          request.isSystemOwner
            ? [
                {
                  label: "For system owners",
                  items: [
                    { id: `bot.account:${botId}`, label: "Change account", emoji: icon("token") },
                    { id: `bot.move:${botId}`, label: "Move", emoji: icon("move") },
                    {
                      id: `bot.remove:${botId}`,
                      label: "Remove",
                      emoji: icon("remove"),
                      danger: true,
                    },
                  ],
                },
              ]
            : [],
        ),
        collapsible([
          {
            label: "Details",
            components: [
              text(
                `**Account:** <@${botId}> · \`${botId}\``,
                runtime?.online && `**Answers in:** ${runtime.ping} ms`,
                runtime?.online && `**Songs waiting:** ${runtime.queued}`,
              ),
            ],
          },
        ]),
      ),
      row(back(request, `sub.view:${bot.subscriptionId}`, "All bots")),
    ]),
    note,
  );
}

const run = (action, title) => ({
  access: "admin",
  on: "bot",
  async run(request, bot) {
    await request.wait();
    await request.core.bots[action](bot.botId, request.by);
    await showBot(request, bot, ["success", title]);
  },
});

async function save(request, bot, fields) {
  await request.wait();
  const { warnings } = await request.core.bots.updateProfile(bot.botId, fields, request.by);
  await showBot(
    request,
    bot,
    warnings.length
      ? ["warning", "Saved, but not everything worked", ...warnings]
      : ["success", "Saved"],
  );
}

const PICTURES = { avatar: "avatarUrl", banner: "bannerUrl" };

export const routes = {
  "bot.view": { access: "admin", on: "bot", run: (request, bot) => showBot(request, bot) },
  "bot.start": run("start", "The bot is online"),
  "bot.stop": run("stop", "The bot is off until someone starts it"),
  "bot.restart": run("restart", "The bot was restarted"),

  "bot.look": {
    access: "admin",
    on: "bot",
    form(request, bot) {
      const profile = request.core.bots.getProfile(bot.botId) ?? {};
      return {
        title: "How the bot looks",
        fields: [
          ask.text({
            id: "name",
            label: "Name",
            hint: "Discord allows two new names per hour.",
            value: profile.name ?? request.core.fleet.statusOf(bot.botId)?.name,
            min: 2,
            max: 32,
          }),
          ask.image({
            id: "avatar",
            label: "Picture",
            hint: "Leave it empty to keep the old one.",
          }),
          ask.image({ id: "banner", label: "Banner", hint: "Leave it empty to keep the old one." }),
          ask.text({
            id: "player",
            label: "Picture in the player",
            hint: "A link that starts with https://. It shows below every song.",
            value: profile.controlPanelImageUrl,
            required: false,
            max: 500,
          }),
          ask.checks({
            id: "remove",
            label: "Remove",
            options: [
              { value: "avatar", label: "The picture" },
              { value: "banner", label: "The banner" },
            ],
          }),
        ],
      };
    },
    async submit(request, bot, answers) {
      const uploads = Object.entries(PICTURES).flatMap(([id, field]) =>
        answers[id]?.[0] ? [[field, answers[id][0].url]] : [],
      );
      // Discord deletes uploads after a day, so they have to reach the bot now.
      if (uploads.length > 0 && !request.core.fleet.isRunning(bot.botId)) {
        throw invalid("Start the bot first. A new picture needs a bot that is online.");
      }
      const removed = answers.remove.map((id) => [PICTURES[id], null]);
      const profile = request.core.bots.getProfile(bot.botId) ?? {};
      const fields = { ...Object.fromEntries([...removed, ...uploads]) };
      if (answers.name !== profile.name) fields.name = answers.name;
      if (answers.player !== (profile.controlPanelImageUrl ?? null)) {
        fields.controlPanelImageUrl = answers.player;
      }
      if (Object.keys(fields).length === 0) {
        await showBot(request, bot, ["info", "Nothing was changed"]);
        return;
      }
      await save(request, bot, fields);
    },
  },

  "bot.behaviour": {
    access: "admin",
    on: "bot",
    form(request, bot) {
      const profile = request.core.bots.getProfile(bot.botId) ?? {};
      const status = profile.statusText?.toUpperCase();
      const isHere = request.guildId === bot.guildId;
      return {
        title: "Status and channel",
        fields: [
          ask.choice({
            id: "status",
            label: "Status",
            options: Object.entries(STATUS).map(([value, label]) => ({
              ...{ value, label },
              selected: value === (Object.hasOwn(STATUS, status) ? status : "ONLINE"),
            })),
          }),
          ask.text({
            id: "activity",
            label: "Activity",
            hint: "Empty shows the song that plays.",
            value: profile.activity,
            required: false,
            max: 128,
          }),
          ask.choice({
            id: "type",
            label: "Kind of activity",
            options: Object.entries(ACTIVITY).map(([value, label]) => ({
              ...{ value, label },
              selected: value === (profile.activityType ?? "LISTENING"),
            })),
          }),
          // Discord's channel list only has the channels of the server someone is in.
          isHere
            ? ask.pick({
                id: "channel",
                kind: "channel",
                label: "Permanent voice channel",
                hint: "The bot waits there when nothing plays. Empty: it leaves.",
                channelTypes: [ChannelType.GuildVoice, ChannelType.GuildStageVoice],
                selected: profile.permChannelId,
                required: false,
              })
            : ask.text({
                id: "channel",
                label: "ID of the permanent voice channel",
                hint: "Open this in the bot's server to choose from a list.",
                value: profile.permChannelId,
                required: false,
                max: 20,
              }),
        ],
      };
    },
    submit: (request, bot, { status, activity, type, channel }) =>
      save(request, bot, {
        statusText: status,
        activity,
        activityType: activity ? type : null,
        permChannelId: channel,
      }),
  },

  "bot.copy": {
    access: "admin",
    on: "bot",
    form: () => ({
      title: "Copy to all bots",
      fields: [
        ask.checks({
          id: "parts",
          label: "What to copy",
          hint: "All other bots of this subscription get the same.",
          required: true,
          options: Object.entries(LOOK).map(([value, { label }]) => ({
            ...{ value, label },
            selected: value !== "name",
          })),
        }),
      ],
    }),
    async submit(request, bot, { parts }) {
      await request.wait();
      const fields = parts.flatMap((part) => LOOK[part].fields);
      const { updated, warnings } = await request.core.bots.copyProfile(
        ...[bot.botId, fields, request.by],
      );
      await showBot(request, bot, [
        warnings.length ? "warning" : "success",
        `Copied to ${updated} other bot(s)`,
        ...[...new Set(warnings)].slice(0, 5),
      ]);
    },
  },

  // For system owners.
  "bot.account": {
    access: "system",
    on: "bot",
    form(request) {
      const free = request.core.tokens.list("available");
      if (free.length === 0) throw invalid("There is no free token in the stock. Add one first.");
      return {
        title: "Change account",
        fields: [
          ask.note(
            "Another Discord account takes this place and gets the same name, picture and settings. It has to be invited to the server.",
          ),
          ask.select({
            id: "token",
            label: "New account",
            options: free.map((token) => ({
              value: token.clientId,
              label: token.clientId,
              description: token.notes ?? undefined,
            })),
          }),
        ],
      };
    },
    async submit(request, bot, { token }) {
      await request.wait();
      const { failed } = await request.core.bots.replaceAccount(bot.botId, token, request.by);
      const updated = request.core.bots.get(bot.recordId);
      await showBot(
        request,
        updated,
        withFailures(["success", "The account was changed", "Invite the new one now."], failed),
      );
    },
  },
  "bot.move": {
    access: "system",
    on: "bot",
    form: () => ({
      title: "Move the bot",
      fields: [
        ask.text({
          id: "target",
          label: "ID of the other subscription",
          hint: "You find it under “Details” of that subscription.",
          max: 60,
        }),
      ],
    }),
    async submit(request, bot, { target }) {
      await request.wait();
      const moved = await request.core.bots.move(bot.botId, target, request.by);
      await showBot(request, moved.bot, withFailures(["success", "The bot moved"], moved.failed));
    },
  },
  "bot.remove": confirmed({
    access: "system",
    on: "bot",
    title: "Remove the bot",
    question: "The bot stops and loses its look. Its token goes back into the stock.",
    confirm: "Yes, remove it",
    back: showBot,
    async run(request, bot) {
      await request.wait();
      const removed = await request.core.bots.remove(bot.botId, request.by);
      await showSubscription(
        request,
        { id: bot.subscriptionId },
        { note: ["success", `${plain(removed.name, 60)} was removed`] },
      );
    },
  }),
};
