/** For system owners: all subscriptions, a search and a way to make one without a code. */
import { ask, button, card, message, pager, row, select, text } from "@umc/core/ui/kit.js";
import { withFailures } from "../Request.js";
import { back, showSubscription, subscriptionLine, subscriptionMenu } from "./dashboard.js";
import { count } from "./shared.js";

const PAGE = 8;
const STATUS = {
  all: "All",
  active: "Active",
  frozen: "Frozen",
  expired: "Ended",
  cancelled: "Cancelled",
};
const MAX_SEARCH = 40;

/** Search words travel in the IDs of the buttons, where a colon would split them. */
const clean = (search) => (search ?? "").replaceAll(":", " ").trim().slice(0, MAX_SEARCH);

export async function showList(request, { status = "all", search = "", page = 0, note } = {}) {
  const { core, icon } = request;
  const words = clean(search);
  const current = Math.max(0, Number(page) || 0);
  const query = { status: status === "all" ? null : status, search: words || null };
  const found = core.subscriptions.list({
    ...query,
    limit: PAGE + 1,
    offset: current * PAGE,
  });
  const items = found.slice(0, PAGE);
  const pages = current + (found.length > PAGE ? 2 : 1);
  await request.show(
    message(
      card(
        "brand",
        text(
          `## ${icon("subscription")} Subscriptions`,
          words && `-# Search: ${words.replace(/[*_~`|\\]/g, "")}`,
        ),
        text(
          items.length
            ? items.map(
                (entry) => `${subscriptionLine(request, entry)} · owner <@${entry.ownerId}>`,
              )
            : "Nothing was found.",
        ),
        subscriptionMenu(request, items),
        select({
          id: `subs.filter:${words}`,
          placeholder: "Show only",
          options: Object.entries(STATUS).map(([value, label]) => ({
            ...{ value, label },
            selected: value === status,
          })),
        }),
        pager({
          ...{ id: `subs.list:${status}:${words}`, page: current, pages },
          labels: { previous: "Previous", next: "Next", page: (number) => `Page ${number}` },
        }),
        row(
          button({
            id: "subs.create",
            label: "New subscription",
            emoji: icon("add"),
            style: "primary",
          }),
          button({ id: "subs.search", label: "Search", emoji: icon("search") }),
          words && button({ id: "subs.list", label: "Show all" }),
          back(request, "system.home", "System"),
        ),
      ),
    ),
    note,
  );
}

export const commands = [];

export const routes = {
  "subs.list": {
    access: "system",
    run: (request, _target, status, search, page) => showList(request, { status, search, page }),
  },
  "subs.filter": {
    access: "system",
    run: (request, _target, search) => showList(request, { status: request.values[0], search }),
  },
  "subs.search": {
    access: "system",
    form: () => ({
      title: "Search subscriptions",
      fields: [
        ask.text({
          id: "search",
          label: "Subscription, owner, server or bot",
          hint: "An ID, or the beginning of one.",
          max: MAX_SEARCH,
        }),
      ],
    }),
    submit: (request, _target, { search }) => showList(request, { search }),
  },
  "subs.create": {
    access: "system",
    form: (request) => ({
      title: "New subscription",
      fields: [
        ask.pick({ id: "owner", kind: "user", label: "Owner" }),
        ask.text({
          id: "server",
          label: "ID of the server",
          value: request.guildId,
          min: 17,
          max: 20,
        }),
        ask.text({
          id: "duration",
          label: "How long",
          hint: "For example 7d, 1mo or 1y",
          value: "1mo",
          max: 8,
        }),
        ask.text({
          id: "bots",
          label: "Number of bots",
          hint: `${request.core.tokens.stock().available} are in stock.`,
          value: 1,
          max: 3,
        }),
      ],
    }),
    async submit(request, _target, { owner, server, duration, bots }) {
      request.requirePerson("owner");
      await request.wait();
      const { subscription, botIds, failed } = await request.core.subscriptions.create({
        ...{ ownerId: owner, guildId: server, duration, maxBots: Number(bots), ...request.by },
      });
      await showSubscription(request, subscription, {
        note: withFailures(
          ["success", `Subscription with ${count(botIds.length, "bot")} created`],
          failed,
        ),
      });
    },
  },
};
