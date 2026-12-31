/** For system owners: numbers, settings, logs and upkeep. */
import {
  ask,
  button,
  card,
  collapsible,
  divider,
  message,
  plain,
  row,
  rows,
  select,
  text,
  timestamp,
} from "@umc/core/ui/kit.js";
import { LOCALES } from "@umc/core/services/SettingsService.js";
import { RESET_SCOPES } from "@umc/core/services/SystemService.js";
import { LOG_CATEGORIES } from "@umc/core/services/AuditService.js";
import { formatBytes, isValidDiscordId } from "@umc/core/utils/helpers.js";
import { back } from "./dashboard.js";
import { count } from "./shared.js";

const LANGUAGE = { en: "English", ar: "العربية" };
const SCOPE = {
  subscriptions: "Subscriptions and bots",
  tokens: "Tokens and bots",
  licenses: "Licences and their use",
  notifications: "Notifications",
  audit: "Audit log",
  all: "Everything",
};
const LOGS_PER_PAGE = 8;

const uptime = (seconds) => {
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  return days ? `${days} d ${hours} h` : hours ? `${hours} h ${minutes} min` : `${minutes} min`;
};

export async function showSystem(request, note) {
  const { core, icon } = request;
  const { subscriptions, bots, tokens, licenses, music, process: runtime } = core.system.stats();
  const problems = [
    bots.problems > 0 && `${icon("warning")} ${count(bots.problems, "bot")} can't start.`,
    tokens.invalid > 0 &&
      `${icon("warning")} ${count(tokens.invalid, "token doesn't", "tokens don't")} work or ${tokens.invalid === 1 ? "is" : "are"} switched off.`,
    tokens.available === 0 &&
      `${icon("warning")} The stock has no free tokens, so codes for new bots can't be redeemed.`,
    subscriptions.expiring > 0 &&
      `${icon("clock")} ${count(subscriptions.expiring, "subscription ends", "subscriptions end")} within a week.`,
  ].filter(Boolean);
  await request.show(
    message(
      card(
        problems.length ? "warning" : "brand",
        text(`## ${icon("stats")} System`),
        text(problems.length ? problems : `${icon("success")} Everything works.`),
        divider(),
        text(
          `**Bots:** ${bots.online} of ${bots.total} online · ${bots.playing} playing for ${count(bots.listeners, "person", "people")}`,
          `**Subscriptions:** ${subscriptions.active} active · ${subscriptions.frozen} frozen · ${subscriptions.expired} ended`,
          `**Tokens:** ${tokens.available} free of ${tokens.total}`,
          `**Licences:** ${licenses.active ?? 0} can be redeemed`,
          `-# Up for ${uptime(runtime.uptimeSeconds)} · ${runtime.memory} memory · Node ${runtime.node}`,
        ),
        collapsible([
          music.topTracks.length > 0 && {
            label: "Most played in 30 days",
            components: [
              text(
                music.topTracks.map(
                  (track, index) =>
                    `**${index + 1}.** ${plain(track.title, 70)} · ${count(track.plays, "time")}`,
                ),
              ),
            ],
          },
        ]),
        rows(
          button({
            id: "subs.list",
            label: "Subscriptions",
            emoji: icon("subscription"),
            style: "primary",
          }),
          button({ id: "token.list", label: "Tokens", emoji: icon("token") }),
          button({ id: "license.list", label: "Licences", emoji: icon("license") }),
          button({ id: "audit.list", label: "Audit log", emoji: icon("audit") }),
          button({ id: "system.home", label: "Refresh", emoji: icon("refresh") }),
          button({ id: "system.settings", label: "Settings", emoji: icon("settings") }),
          button({ id: "logs.list", label: "Log channels", emoji: icon("info") }),
          button({ id: "system.upkeep", label: "Upkeep", emoji: icon("history") }),
        ),
      ),
    ),
    note,
  );
}

async function showLogs(request, note, chosen = null) {
  const channels = request.core.audit.channels();
  const open = channels.find((entry) => entry.category === chosen);
  await request.show(
    message(
      card(
        "brand",
        text(
          `## ${request.icon("info")} Log channels`,
          "The controller writes what happens into channels of your server.",
        ),
        text(
          channels.map(
            (entry) => `**${entry.label}:** ${entry.enabled ? `<#${entry.channelId}>` : "off"}`,
          ),
        ),
        select({
          id: "logs.open",
          placeholder: "Choose what to log",
          options: channels.map((entry) => ({
            value: entry.category,
            label: entry.label,
            selected: entry.category === chosen,
          })),
        }),
        open && text(`**${open.label}** goes to:`),
        open &&
          row({
            type: 8,
            custom_id: `logs.set:${open.category}`,
            channel_types: [0, 5, 11, 12],
            placeholder: request.guildId ? "Choose a channel" : "Open this in a server to choose",
            disabled: !request.guildId,
            default_values:
              open.enabled && request.guildId ? [{ id: open.channelId, type: "channel" }] : [],
          }),
        row(
          open?.enabled &&
            button({
              id: `logs.off:${open.category}`,
              label: "Switch off",
              emoji: request.icon("remove"),
            }),
          back(request, "system.home", "System"),
        ),
      ),
    ),
    note,
  );
}

/** `before` is the oldest entry of the page above. */
async function showAudit(request, category = "", before = "") {
  const entries = request.core.audit.list({
    limit: LOGS_PER_PAGE + 1,
    category: category || null,
    before: before ? Number(before) : null,
  });
  const shown = entries.slice(0, LOGS_PER_PAGE);
  await request.show(
    message(
      card(
        "brand",
        text(`## ${request.icon("audit")} Audit log`),
        text(
          shown.length
            ? shown.map(
                (entry) =>
                  `${entry.status === "failed" ? "⛔ " : ""}**${plain(entry.action, 80)}** · ${timestamp(entry.createdAt, "R")}\n-# ${isValidDiscordId(entry.userId) ? `<@${entry.userId}>` : plain(entry.userId ?? "The system")}${entry.botId ? ` · bot <@${entry.botId}>` : ""}${entry.subscriptionId ? ` · ${entry.subscriptionId}` : ""}`,
              )
            : "Nothing has happened here yet.",
        ),
        select({
          id: "audit.filter",
          placeholder: "Show only one kind",
          options: [
            { value: "all", label: "Everything", selected: !category },
            ...Object.entries(LOG_CATEGORIES).map(([value, label]) => ({
              ...{ value, label },
              selected: value === category,
            })),
          ],
        }),
        row(
          back(request, "system.home", "System"),
          before && button({ id: `audit.list:${category}`, label: "Newest" }),
          entries.length > LOGS_PER_PAGE &&
            button({
              id: `audit.list:${category}:${shown.at(-1).id}`,
              label: "Older",
              emoji: request.icon("history"),
            }),
        ),
      ),
    ),
  );
}

async function showUpkeep(request, note) {
  const { core, icon } = request;
  const { ok, issues } = core.system.validate();
  const backups = core.system.listBackups();
  await request.show(
    message(
      card(
        ok ? "brand" : "warning",
        text(`## ${icon("history")} Upkeep`),
        text(
          ok
            ? `${icon("success")} The data has no contradictions.`
            : issues.map((issue) => `${icon("warning")} ${issue.problem}: ${issue.count}`),
        ),
        text(
          `**Backups:** ${backups.length}${backups[0] ? `, the last one ${timestamp(backups[0].createdAt, "R")}` : ""}`,
          ...backups
            .slice(0, 5)
            .map((file) => `-# ${plain(file.name)} · ${formatBytes(file.size)}`),
          "-# One is made every day. The last 14 days are kept.",
        ),
        row(
          button({ id: "system.backup", label: "Back up now", emoji: icon("add") }),
          button({
            id: "system.repair",
            label: "Repair",
            emoji: icon("settings"),
            disabled: !issues.some((issue) => issue.canRepair),
          }),
          button({ id: "token.check", label: "Check tokens", emoji: icon("token") }),
          button({ id: "system.reset", label: "Reset", emoji: icon("remove"), style: "danger" }),
        ),
        row(back(request, "system.home", "System")),
      ),
    ),
    note,
  );
}

const system = (run) => ({ access: "system", run });

export const commands = [
  {
    name: "system",
    description: "For the owners of this system",
    isHidden: true,
    async run(request) {
      request.core.access.requireSystem(request.userId);
      await showSystem(request);
    },
  },
];

export const routes = {
  "system.home": system((request) => showSystem(request)),
  "system.upkeep": system((request) => showUpkeep(request)),
  "system.backup": system(async (request) => {
    await request.wait();
    const { name } = await request.core.system.backup(request.by);
    await showUpkeep(request, ["success", "The backup is ready", `\`${name}\``]);
  }),
  "system.repair": system(async (request) => {
    const { repaired } = request.core.system.repair(request.by);
    await showUpkeep(request, ["success", `${count(repaired, "row")} repaired`]);
  }),
  "system.reset": {
    access: "system",
    form: () => ({
      title: "Reset",
      fields: [
        ask.note("A backup is made first. There is no other way back."),
        ask.choice({
          id: "scope",
          label: "What to delete",
          options: RESET_SCOPES.map((value) => ({ value, label: SCOPE[value] ?? value })),
        }),
        ask.text({ id: "word", label: "Write RESET to go on", max: 5, required: false }),
      ],
    }),
    async submit(request, _target, { scope, word }) {
      if (word !== "RESET") {
        await showUpkeep(request, ["info", "Nothing was deleted", "The word RESET was missing."]);
        return;
      }
      await request.wait();
      const { backup } = await request.core.system.reset(scope, request.by);
      await showUpkeep(request, [
        "success",
        `Deleted: ${SCOPE[scope]}`,
        `The backup is \`${backup.name}\`.`,
      ]);
    },
  },
  "system.settings": {
    access: "system",
    form(request) {
      const settings = request.core.settings.all();
      const added = settings.ownerIds.filter((id) => !settings.fixedOwnerIds.includes(id));
      return {
        title: "Settings",
        fields: [
          ask.pick({
            id: "owners",
            kind: "user",
            label: "System owners",
            hint: "They can do everything. The ones from the environment always stay.",
            selected: added,
            required: false,
            max: 10,
          }),
          ask.choice({
            id: "locale",
            label: "Language of new music bots",
            options: LOCALES.map((value) => ({
              ...{ value, label: LANGUAGE[value] },
              selected: value === settings.defaultLocale,
            })),
          }),
          ask.text({
            id: "color",
            label: "Colour of messages",
            hint: "Six hexadecimal digits. Empty is the green of the logo.",
            placeholder: "#1AD688",
            value: settings.accentColor,
            required: false,
            max: 7,
          }),
          ask.toggle({
            id: "ramadan",
            label: "Ramadan mode",
            hint: settings.contentGuardReady
              ? "The music bots only play Quran, nasheeds and lectures."
              : "Needs RAMADAN_GUARD_API_KEY in the environment.",
            value: settings.ramadanMode,
          }),
          ask.toggle({
            id: "modern",
            label: "Newest Discord components",
            hint: "Menus and parts that open. Off, everything is shown with plain buttons.",
            value: settings.newComponents,
          }),
        ],
      };
    },
    async submit(request, _target, { owners, locale, color, ramadan, modern }) {
      request.core.settings.update(
        {
          ownerIds: [owners].flat().filter(Boolean),
          defaultLocale: locale,
          accentColor: color && !color.startsWith("#") ? `#${color}` : color,
          ramadanMode: ramadan,
          newComponents: modern,
        },
        request.by,
      );
      if (request.isSystemOwner) await showSystem(request, ["success", "The settings are saved"]);
      else await request.tell("success", "Saved. You are no longer a system owner.");
    },
  },

  "logs.list": system((request) => showLogs(request)),
  "logs.open": system((request) => showLogs(request, undefined, request.values[0])),
  "logs.set": system(async (request, _target, category) => {
    const [channelId] = request.values;
    const channel = request.interaction.channels?.get(channelId);
    const mine = channel?.permissionsFor?.(request.interaction.client.user);
    if (mine && !mine.has(["ViewChannel", "SendMessages"])) {
      await showLogs(
        request,
        ["warning", "I can't write in that channel", "Allow me to see it and to send messages."],
        category,
      );
      return;
    }
    request.core.audit.setChannel(category, channelId, request.by);
    await showLogs(request, ["success", `${LOG_CATEGORIES[category]} goes to <#${channelId}>`]);
  }),
  "logs.off": system(async (request, _target, category) => {
    request.core.audit.setChannel(category, null, request.by);
    await showLogs(request, ["success", `${LOG_CATEGORIES[category]} is switched off`]);
  }),

  "audit.list": system((request, _target, category, before) =>
    showAudit(request, category, before),
  ),
  "audit.filter": system((request) =>
    showAudit(request, request.values[0] === "all" ? "" : request.values[0]),
  ),
};
