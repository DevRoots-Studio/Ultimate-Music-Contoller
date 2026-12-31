/** The dashboard of customers: their subscriptions, and what they can do with one. */
import {
  actions,
  ask,
  button,
  card,
  collapsible,
  divider,
  linkButton,
  message,
  pager,
  paginate,
  plain,
  row,
  rows,
  select,
  text,
} from "@umc/core/ui/kit.js";
import { MAX_ADMINS } from "@umc/core/services/SubscriptionService.js";
import { formatDuration } from "@umc/core/utils/helpers.js";
import { emptyView, withFailures } from "../Request.js";
import { confirmed } from "../router.js";
import { botState, count, endLine, serverName, stateOf } from "./shared.js";
import { showList } from "./subscriptions.js";

const PAGE = 10;

/** Someone with one subscription goes straight to it. */
export async function showHome(request, { note, page = 0 } = {}) {
  const { core, icon, userId } = request;
  const all = core.subscriptions.listForUser(userId);
  if (all.length === 1) return showSubscription(request, all[0], { note });
  if (all.length === 0) {
    return request.show(
      emptyView(
        `${icon("subscription")} You don't have a subscription yet`,
        "With a code you get your own music bots. Someone who already has a subscription can also make you an admin of it.",
        row(
          button({
            id: "redeem.code",
            label: "I have a code",
            emoji: icon("license"),
            style: "primary",
          }),
        ),
      ),
      note,
    );
  }
  const list = paginate(all, page, PAGE);
  return request.show(
    message(
      card(
        "brand",
        text(
          `## ${icon("dashboard")} Your subscriptions`,
          `-# ${count(all.length, "subscription")}. Choose one to manage its bots.`,
        ),
        text(list.items.map((entry) => subscriptionLine(request, entry))),
        subscriptionMenu(request, list.items),
        pager({ id: "home.page", ...list }),
      ),
    ),
    note,
  );
}

export function subscriptionLine(request, subscription) {
  const state = stateOf(subscription);
  const used = request.core.bots.listBySubscription(subscription.id).length;
  return `${state.sign} **${serverName(request, subscription)}** · ${count(used, "bot")}\n-# ${endLine(subscription)}`;
}

export const subscriptionMenu = (request, subscriptions) =>
  select({
    id: "sub.view",
    placeholder: "Open a subscription",
    options: subscriptions.map((entry) => ({
      value: entry.id,
      label: serverName(request, entry).replaceAll("\\", ""),
      description: `${stateOf(entry).label} · ${entry.id}`,
    })),
  });

/** One subscription with its bots. What someone can't do isn't shown to them. */
export async function showSubscription(request, target, { note, page = 0 } = {}) {
  const { core, icon, userId } = request;
  const subscription = core.subscriptions.get(target.id);
  const level = core.access.levelOf(userId, subscription);
  const isOwner = level === "owner" || level === "system";
  const { id } = subscription;
  const state = stateOf(subscription);
  const list = paginate(core.bots.listBySubscription(id), page, PAGE);
  const bots = await core.bots.describeAll(list.items);
  const total = core.bots.listBySubscription(id).length;
  const runs = core.subscriptions.isRunning(subscription);
  const admins = core.subscriptions.listAdmins(id);
  const hasMore = request.isSystemOwner || core.subscriptions.listForUser(userId).length > 1;

  await request.show(
    message([
      card(
        state.tone,
        text(
          `## ${serverName(request, subscription, bots)}`,
          `${state.sign} **${state.label}** · ${endLine(subscription)}`,
        ),
        divider(),
        text(
          bots.length
            ? bots.map((bot) => {
                const { sign, label } = botState(bot);
                return `${sign} **${bot.slot}. ${plain(bot.name, 40)}** · ${label}`;
              })
            : "This subscription has no bots yet.",
          total < subscription.maxBots &&
            `-# ${count(subscription.maxBots - total, "place is", "places are")} still free.`,
        ),
        select({
          id: "bot.view",
          placeholder: "Open a bot to change its look or status",
          options: bots.map((bot) => ({
            value: bot.botId,
            label: `${bot.slot}. ${bot.name}`,
            description: botState(bot).label.replaceAll("\\", ""),
          })),
        }),
        pager({ id: `sub.view:${id}`, ...list }),
        row(
          button({
            id: `sub.start:${id}`,
            label: "Start all",
            emoji: icon("play"),
            disabled: !runs || total === 0,
          }),
          button({
            id: `sub.stop:${id}`,
            label: "Stop all",
            emoji: icon("stop"),
            disabled: total === 0,
          }),
          button({
            id: `sub.restart:${id}`,
            label: "Restart all",
            emoji: icon("refresh"),
            disabled: !runs || total === 0,
          }),
          button({
            id: `sub.invites:${id}`,
            label: "Invite bots",
            emoji: icon("link"),
            disabled: total === 0,
          }),
        ),
        collapsible([
          {
            label: "Details",
            components: [
              text(
                `**Owner:** <@${subscription.ownerId}>`,
                `**Admins:** ${admins.length ? admins.map((admin) => `<@${admin.userId}>`).join(" ") : "none"}`,
                `**Commands in chat:** ${subscription.prefix ? `start with \`${subscription.prefix}\`` : "work without a prefix"}`,
                `**Bots:** ${total} of ${subscription.maxBots}`,
                `-# ${id} · server ${subscription.guildId}`,
              ),
            ],
          },
        ]),
        isOwner &&
          actions(
            [
              button({ id: `sub.prefix:${id}`, label: "Prefix", emoji: icon("edit") }),
              button({ id: `sub.admins:${id}`, label: "Admins", emoji: icon("admin") }),
              button({ id: `redeem.code::${id}`, label: "Add a code", emoji: icon("license") }),
            ],
            [
              {
                label: "Subscription",
                items: [
                  subscription.status === "frozen"
                    ? { id: `sub.unfreeze:${id}`, label: "Unfreeze", emoji: icon("unfreeze") }
                    : {
                        id: `sub.freeze:${id}`,
                        label: "Freeze",
                        description: subscription.freezeUsed
                          ? "Already used"
                          : "Stops the time, possible once",
                        emoji: icon("freeze"),
                        disabled: !runs || (subscription.freezeUsed && !request.isSystemOwner),
                      },
                  {
                    id: `sub.transfer:${id}`,
                    label: "Give to someone else",
                    emoji: icon("owner"),
                    danger: true,
                  },
                ],
              },
            ],
          ),
      ),
      request.isSystemOwner && systemTools(request, subscription),
      hasMore &&
        row(
          button({
            id: request.isSystemOwner ? "subs.list" : "home.page",
            label: "All subscriptions",
            emoji: icon("back"),
          }),
        ),
    ]),
    note,
  );
}

function systemTools({ icon }, { id, status }) {
  const isOver = status === "cancelled" || status === "expired";
  return card(
    "muted",
    text("-# For system owners"),
    actions(
      [
        isOver
          ? button({ id: `sub.restore:${id}`, label: "Restore", emoji: icon("refresh") })
          : button({ id: `sub.extend:${id}`, label: "Add time", emoji: icon("clock") }),
        button({ id: `sub.provision:${id}`, label: "Add bots", emoji: icon("bot") }),
        button({ id: `sub.limit:${id}`, label: "Bot limit", emoji: icon("settings") }),
      ],
      [
        {
          label: "Careful",
          items: [
            !isOver && {
              id: `sub.reduce:${id}`,
              label: "Take time away",
              emoji: icon("clock"),
              danger: true,
            },
            status !== "cancelled" && {
              id: `sub.cancel:${id}`,
              label: "Cancel",
              emoji: icon("disconnect"),
              danger: true,
            },
            { id: `sub.delete:${id}`, label: "Delete", emoji: icon("remove"), danger: true },
          ],
        },
      ],
    ),
  );
}

async function showAdmins(request, subscription, note) {
  const admins = request.core.subscriptions.listAdmins(subscription.id);
  const names = await Promise.all(admins.map((admin) => request.core.discord.user(admin.userId)));
  await request.show(
    message(
      card(
        "brand",
        text(
          `## ${request.icon("admin")} Admins`,
          "Admins see this subscription, start and stop its bots and change how they look.",
        ),
        text(
          admins.length
            ? admins.map((admin) => `• <@${admin.userId}>`)
            : "There are no admins yet.",
        ),
        admins.length < MAX_ADMINS &&
          row({
            type: 5,
            custom_id: `sub.admin-add:${subscription.id}`,
            placeholder: "Make someone an admin",
          }),
        select({
          id: `sub.admin-remove:${subscription.id}`,
          placeholder: "Remove an admin",
          options: admins.map((admin, index) => ({
            value: admin.userId,
            label: names[index]?.name ?? admin.userId,
          })),
        }),
        row(back(request, `sub.view:${subscription.id}`)),
      ),
    ),
    note,
  );
}

export const back = ({ icon }, id, label = "Back") => button({ id, label, emoji: icon("back") });

async function showInvites(request, subscription, page = 0) {
  const all = await request.core.bots.describeAll(
    request.core.bots.listBySubscription(subscription.id),
  );
  const missing = all.filter((bot) => bot.runtime?.online && !bot.runtime.isInServer);
  const list = paginate(all, page, 20);
  await request.show(
    message(
      card(
        "brand",
        text(
          `## ${request.icon("link")} Invite your bots`,
          `Each link opens Discord with ${serverName(request, subscription, all)} already chosen.`,
          missing.length > 0 &&
            `Not in the server yet: ${missing.map((bot) => `**${plain(bot.name, 40)}**`).join(", ")}`,
        ),
        rows(list.items.map((bot) => linkButton({ url: bot.inviteUrl, label: bot.name }))),
        pager({ id: `sub.invites:${subscription.id}`, ...list }),
        row(back(request, `sub.view:${subscription.id}`)),
      ),
    ),
  );
}

const ALL = { start: "started", stop: "stopped", restart: "restarted" };

const forAll = (action) => ({
  access: "admin",
  on: "subscription",
  async run(request, subscription) {
    await request.wait();
    const { done, failed } = await request.core.bots.forAll(subscription.id, action, request.by);
    await showSubscription(request, subscription, {
      note: withFailures(["success", `${count(done, "bot")} ${ALL[action]}`], failed),
    });
  },
});

/** An owner's action whose only result is a changed subscription. */
const change = (access, title, work) => ({
  access,
  on: "subscription",
  async run(request, subscription) {
    await request.wait();
    const { failed } = await work(request, subscription);
    await showSubscription(request, subscription, {
      note: withFailures(["success", title], failed),
    });
  },
});

const showAgain = (request, subscription, note) =>
  showSubscription(request, subscription, { note });

const duration = (label) =>
  ask.text({ id: "duration", label, hint: "For example 12h, 7d, 2w, 1mo or 1y", max: 8 });

/** A dialog that asks for a duration. */
const timeForm = (title, label, work) => ({
  access: "system",
  on: "subscription",
  form: () => ({ title, fields: [duration(label)] }),
  async submit(request, subscription, answers) {
    await request.wait();
    const { failed } = await work(request, subscription, answers.duration);
    await showAgain(
      request,
      subscription,
      withFailures(["success", `${title}: ${formatDuration(answers.duration)}`], failed),
    );
  },
});

const amountForm = (title, label, work) => ({
  access: "system",
  on: "subscription",
  form: (_request, { maxBots }) => ({
    title,
    fields: [ask.text({ id: "amount", label, max: 3, placeholder: String(maxBots) })],
  }),
  async submit(request, subscription, { amount }) {
    await request.wait();
    await showAgain(request, subscription, await work(request, subscription, Number(amount)));
  },
});

export const commands = [
  {
    name: "dashboard",
    description: "Manage your music bots",
    run: (request) => showHome(request),
  },
];

export const routes = {
  "home.page": {
    access: "everyone",
    run: (request, _target, page) => showHome(request, { page }),
  },
  "sub.view": {
    access: "admin",
    on: "subscription",
    run: (request, subscription, page) => showSubscription(request, subscription, { page }),
  },
  "sub.start": forAll("start"),
  "sub.stop": forAll("stop"),
  "sub.restart": forAll("restart"),
  "sub.invites": { access: "admin", on: "subscription", run: showInvites },
  "sub.prefix": {
    access: "owner",
    on: "subscription",
    form: (_request, { prefix }) => ({
      title: "Commands in chat",
      fields: [
        ask.text({
          id: "prefix",
          label: "Prefix",
          hint: "With ! people write !play. Leave it empty so that play alone works.",
          value: prefix,
          max: 5,
          required: false,
        }),
      ],
    }),
    async submit(request, subscription, { prefix }) {
      const saved = request.core.subscriptions.setPrefix(subscription.id, prefix, request.by);
      await showAgain(request, subscription, [
        "success",
        saved.prefix
          ? `Commands in chat now start with ${saved.prefix}`
          : "Commands in chat now work without a prefix",
      ]);
    },
  },
  "sub.admins": {
    access: "owner",
    on: "subscription",
    run: (request, subscription) => showAdmins(request, subscription),
  },
  "sub.admin-add": {
    access: "owner",
    on: "subscription",
    async run(request, subscription) {
      const [userId] = request.values;
      const user = request.interaction.users?.get(userId);
      if (user?.bot) {
        await showAdmins(request, subscription, ["warning", "A bot can't be an admin"]);
        return;
      }
      request.core.subscriptions.addAdmin(subscription.id, userId, request.by);
      await showAdmins(request, subscription, ["success", `<@${userId}> is now an admin`]);
    },
  },
  "sub.admin-remove": {
    access: "owner",
    on: "subscription",
    async run(request, subscription) {
      const [userId] = request.values;
      request.core.subscriptions.removeAdmin(subscription.id, userId, request.by);
      await showAdmins(request, subscription, ["success", `<@${userId}> is no longer an admin`]);
    },
  },
  "sub.freeze": confirmed({
    title: "Freeze the subscription",
    question:
      "The bots go offline and the time stops until you unfreeze it. A subscription can freeze **once**.",
    confirm: "Yes, freeze it",
    back: showAgain,
    ...change("owner", "The subscription is frozen", (request, { id }) =>
      request.core.subscriptions.freeze(id, { ...request.by, force: request.isSystemOwner }),
    ),
  }),
  "sub.unfreeze": change("owner", "The subscription runs again", (request, { id }) =>
    request.core.subscriptions.unfreeze(id, request.by),
  ),
  "sub.transfer": {
    access: "owner",
    on: "subscription",
    form: () => ({
      title: "Give to someone else",
      fields: [
        ask.note("The new owner gets everything. You lose access unless they make you an admin."),
        ask.pick({ id: "user", kind: "user", label: "New owner" }),
        ask.toggle({ id: "sure", label: "Yes, give it away" }),
      ],
    }),
    async submit(request, subscription, { user, sure }) {
      if (!sure) {
        await showAgain(request, subscription, ["info", "Nothing was changed"]);
        return;
      }
      request.requirePerson("user");
      request.core.subscriptions.transfer(subscription.id, user, request.by);
      const note = ["success", `<@${user}> owns the subscription now`];
      if (request.isSystemOwner) await showAgain(request, subscription, note);
      else await showHome(request, { note });
    },
  },

  // For system owners.
  "sub.extend": timeForm("Time added", "How much time", (request, { id }, time) =>
    request.core.subscriptions.extend(id, time, request.by),
  ),
  "sub.reduce": timeForm("Time taken away", "How much time to take away", (request, { id }, time) =>
    request.core.subscriptions.reduce(id, time, request.by),
  ),
  "sub.restore": {
    access: "system",
    on: "subscription",
    form: () => ({
      title: "Restore the subscription",
      fields: [
        ask.text({
          id: "duration",
          label: "New time",
          hint: "For example 1mo. Empty keeps the time that was left.",
          required: false,
          max: 8,
        }),
      ],
    }),
    async submit(request, subscription, answers) {
      await request.wait();
      const { failed } = await request.core.subscriptions.restore(subscription.id, {
        ...{ duration: answers.duration, ...request.by },
      });
      await showAgain(
        request,
        subscription,
        withFailures(["success", "The subscription is back"], failed),
      );
    },
  },
  "sub.limit": amountForm(
    "Change the bot limit",
    "Highest number of bots",
    (request, { id }, n) => {
      const { maxBots } = request.core.subscriptions.setMaxBots(id, n, request.by);
      return ["success", `It can have ${count(maxBots, "bot")} now`];
    },
  ),
  "sub.provision": amountForm("Add bots", "How many bots", async (request, { id }, amount) => {
    const { botIds, failed } = await request.core.bots.provision(id, amount, request.by);
    return withFailures(["success", `${count(botIds.length, "bot")} added`], failed);
  }),
  "sub.cancel": confirmed({
    title: "Cancel the subscription",
    question: "Its bots stop. You can restore it later, with the time that was left.",
    confirm: "Yes, cancel it",
    back: showAgain,
    ...change("system", "The subscription is cancelled", (request, { id }) =>
      request.core.subscriptions.cancel(id, request.by),
    ),
  }),
  "sub.delete": confirmed({
    access: "system",
    on: "subscription",
    title: "Delete the subscription",
    question:
      "The subscription, its admins and the look of its bots are gone for good. The tokens go back into the stock.",
    confirm: "Yes, delete it for good",
    back: showAgain,
    async run(request, subscription) {
      await request.wait();
      const { botIds } = await request.core.subscriptions.remove(subscription.id, request.by);
      await showList(request, {
        note: [
          "success",
          "Subscription deleted",
          `${count(botIds.length, "token")} back in stock.`,
        ],
      });
    },
  }),
};
