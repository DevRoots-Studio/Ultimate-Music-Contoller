/** For system owners: the stock of Discord accounts. A token itself is never shown. */
import {
  ask,
  button,
  card,
  message,
  pager,
  paginate,
  plain,
  row,
  select,
  text,
  timestamp,
} from "@umc/core/ui/kit.js";
import { TOKEN_FILTERS } from "@umc/core/services/TokenService.js";
import { confirmed } from "../router.js";
import { back } from "./dashboard.js";
import { count } from "./shared.js";

const PAGE = 10;
const FILTER = { all: "All", available: "Free", used: "Used by a bot", invalid: "Not working" };
const STATE = {
  available: ["🟢", "Free"],
  assigned: ["🔵", "Used"],
  broken: ["🔴", "Refused by Discord"],
  disabled: ["⚫", "Switched off"],
  revoked: ["⚫", "Revoked"],
};

const stateOf = (token) => STATE[token.state] ?? ["⚪", token.state];

async function showTokens(request, { filter = "all", page = 0, note } = {}) {
  const { core, icon } = request;
  const stock = core.tokens.stock();
  const list = paginate(core.tokens.list(filter), page, PAGE);
  await request.show(
    message(
      card(
        stock.available === 0 ? "warning" : "brand",
        text(
          `## ${icon("token")} Tokens`,
          `**${stock.available}** free · **${stock.assigned}** used · **${stock.invalid}** not working`,
        ),
        text(
          list.items.length
            ? list.items.map((token) => {
                const [sign, label] = stateOf(token);
                return `${sign} <@${token.clientId}> · ${label}${token.notes ? ` · ${plain(token.notes, 40)}` : ""}`;
              })
            : "There are no tokens here.",
        ),
        select({
          id: "token.view",
          placeholder: "Open a token",
          options: list.items.map((token) => ({
            value: token.clientId,
            label: token.clientId,
            description: stateOf(token)[1],
          })),
        }),
        select({
          id: "token.filter",
          placeholder: "Show only",
          options: TOKEN_FILTERS.map((value) => ({
            ...{ value, label: FILTER[value] },
            selected: value === filter,
          })),
        }),
        pager({ id: `token.list:${filter}`, ...list }),
        row(
          button({ id: "token.add", label: "Add tokens", emoji: icon("add"), style: "primary" }),
          button({ id: "token.check", label: "Check all", emoji: icon("refresh") }),
          back(request, "system.home", "System"),
        ),
      ),
    ),
    note,
  );
}

async function showToken(request, id, note) {
  const { core, icon } = request;
  const token = core.tokens.get(id);
  const [sign, label] = stateOf(token);
  // Discord may be out of reach.
  const name = (await core.discord.user(token.clientId))?.name ?? token.clientId;
  await request.show(
    message(
      card(
        ["available", "assigned"].includes(token.state) ? "brand" : "warning",
        text(`## ${plain(name, 60)}`, `${sign} **${label}**`),
        text(
          `**Account:** <@${token.clientId}> · \`${token.clientId}\``,
          token.subscriptionId && `**Subscription:** \`${token.subscriptionId}\``,
          token.notes && `**Note:** ${plain(token.notes)}`,
          token.lastValidationError && `**Problem:** ${plain(token.lastValidationError)}`,
          `-# Added ${timestamp(token.addedAt, "R")}${token.lastValidatedAt ? ` · worked ${timestamp(token.lastValidatedAt, "R")}` : ""}`,
        ),
        row(
          button({
            id: `token.renew:${token.clientId}`,
            label: "Enter a new token",
            emoji: icon("edit"),
          }),
          ["available", "assigned"].includes(token.state)
            ? button({
                id: `token.off:${token.clientId}`,
                label: "Switch off",
                emoji: icon("stop"),
              })
            : button({
                id: `token.on:${token.clientId}`,
                label: "Switch on",
                emoji: icon("play"),
              }),
          token.botId &&
            button({ id: `bot.view:${token.botId}`, label: "Open the bot", emoji: icon("bot") }),
          !token.botId &&
            button({
              id: `token.delete:${token.clientId}`,
              label: "Delete",
              emoji: icon("remove"),
              style: "danger",
            }),
          back(request, "token.list", "Tokens"),
        ),
      ),
    ),
    note,
  );
}

export const commands = [];

export const routes = {
  "token.list": {
    access: "system",
    run: (request, _target, filter, page) => showTokens(request, { filter, page }),
  },
  "token.filter": {
    access: "system",
    run: (request) => showTokens(request, { filter: request.values[0] }),
  },
  "token.view": {
    access: "system",
    run: (request, _target, id) => showToken(request, id ?? request.values[0]),
  },
  "token.add": {
    access: "system",
    form: () => ({
      title: "Add tokens",
      fields: [
        ask.note(
          "You get a token in Discord's developer portal under “Bot”. Switch on “Message Content Intent” there too. Tokens are stored encrypted and never shown again.",
        ),
        ask.text({
          id: "tokens",
          label: "Tokens",
          hint: "One per line, at most 50.",
          long: true,
          max: 4000,
        }),
      ],
    }),
    async submit(request, _target, { tokens }) {
      await request.wait();
      const results = await request.core.tokens.addMany(tokens, request.by);
      const added = results.filter((result) => result.ok);
      const wrong = results.filter((result) => !result.ok);
      await showTokens(request, {
        note: [
          wrong.length ? "warning" : "success",
          `${count(added.length, "token")} added`,
          ...wrong.slice(0, 8).map((result) => `Line ${result.position}: ${result.message}`),
          ...added
            .flatMap(({ identity, warnings }) =>
              warnings.map((warning) => `${plain(identity.name, 40)}: ${warning}`),
            )
            .slice(0, 8),
        ],
      });
    },
  },
  "token.check": {
    access: "system",
    async run(request) {
      await request.wait();
      const { checked, broken, unreachable } = await request.core.tokens.checkAll(request.by);
      await showTokens(request, {
        note: [
          broken || unreachable ? "warning" : "success",
          `${count(checked, "token")} checked`,
          broken > 0 && `Discord refuses ${broken} of them. They need a new token.`,
          unreachable > 0 && `Discord didn't answer for ${unreachable}. Try those again later.`,
        ].filter(Boolean),
      });
    },
  },
  "token.renew": {
    access: "system",
    form: () => ({
      title: "Enter a new token",
      fields: [
        ask.text({
          id: "token",
          label: "New token of the same account",
          hint: "After you reset it in Discord's developer portal.",
          max: 120,
        }),
      ],
    }),
    async submit(request, _target, { token }, id) {
      await request.wait();
      await request.core.tokens.replaceSecret(id, token, request.by);
      await showToken(request, id, ["success", "The new token works"]);
    },
  },
  "token.off": {
    access: "system",
    async run(request, _target, id) {
      await request.wait();
      await request.core.tokens.setState(id, "disabled", request.by);
      await showToken(request, id, ["success", "Switched off. A bot that used it has stopped."]);
    },
  },
  "token.on": {
    access: "system",
    async run(request, _target, id) {
      await request.wait();
      await request.core.tokens.setState(id, "available", request.by);
      await showToken(request, id, ["success", "Switched on"]);
    },
  },
  "token.delete": confirmed({
    access: "system",
    title: "Delete the token",
    question: "It is gone from the stock. You can add it again later.",
    confirm: "Yes, delete it",
    back: (request, _target, note) => showTokens(request, { note }),
    async run(request, _target, id) {
      request.core.tokens.remove(id, request.by);
      await showTokens(request, { note: ["success", "The token was deleted"] });
    },
  }),
};
