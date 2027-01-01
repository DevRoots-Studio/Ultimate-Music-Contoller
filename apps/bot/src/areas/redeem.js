/** Turning a code into a subscription or into more time. */
import { ask, button, card, message, row, select, text, timestamp } from "@umc/core/ui/kit.js";
import { formatDuration } from "@umc/core/utils/helpers.js";
import { withFailures } from "../Request.js";
import { showSubscription } from "./dashboard.js";
import { count, serverName, stateOf } from "./shared.js";

/** What the code is worth, and the two things that can be done with it. */
async function showCode(request, code) {
  const { core, icon, userId } = request;
  const license = core.licenses.check(code);
  const own = core.subscriptions.listForUser(userId);
  await request.show(
    message(
      card(
        "success",
        text(
          `## ${icon("license")} This code works`,
          `It gives **${count(license.maxBotsPerUse, "music bot")}** for **${formatDuration(license.duration)}**.`,
        ),
        row(
          button({
            id: `redeem.new:${license.code}`,
            label: "Start a new subscription",
            emoji: icon("add"),
            style: "primary",
          }),
        ),
        select({
          id: `redeem.into:${license.code}`,
          placeholder: "Or add the time to a subscription",
          options: own.map((entry) => ({
            value: entry.id,
            label: serverName(request, entry).replaceAll("\\", ""),
            description: `${stateOf(entry).label} · ${entry.id}`,
          })),
        }),
      ),
    ),
  );
}

async function redeemInto(request, code, subscriptionId) {
  request.core.access.require(request.userId, "admin", { subscriptionId });
  await request.wait();
  const { subscription, botIds, failed } = await request.core.licenses.redeemInto({
    ...{ code, subscriptionId, ...request.by },
  });
  await showSubscription(request, subscription, {
    note: withFailures(
      [
        "success",
        "The code was added to your subscription",
        ...(botIds.length ? [`${count(botIds.length, "new bot")} came with it.`] : []),
      ],
      failed,
    ),
  });
}

const codeForm = () => ({
  title: "Redeem a code",
  fields: [
    ask.text({ id: "code", label: "Your code", placeholder: "UMC-XXXX-XXXX-XXXX", max: 64 }),
  ],
});

export const commands = [
  {
    name: "redeem",
    description: "Use a code for new music bots or more time",
    options: [{ type: 3, name: "code", description: "The code you got", max_length: 64 }],
    async run(request, { code }) {
      if (code) await showCode(request, code);
      else await request.controller.open(request, "redeem.code");
    },
  },
  {
    name: "redeem-history",
    description: "See the codes you have used",
    async run(request) {
      const uses = request.core.licenses.history(request.userId, 15);
      const lines = uses.map(
        (use) =>
          `**${formatDuration(use.duration)}** · ${timestamp(use.createdAt, "D")}\n-# ${use.code} → ${use.subscriptionId}`,
      );
      await request.show(
        message(
          card(
            "brand",
            text(`## ${request.icon("history")} Codes you have used`),
            text(lines.length ? lines : "You haven't used a code yet."),
          ),
        ),
      );
    },
  },
];

export const routes = {
  // With a subscription as second argument the code goes there without another question.
  "redeem.code": {
    access: "everyone",
    form: codeForm,
    submit: (request, _target, { code }, _none, subscriptionId) =>
      subscriptionId ? redeemInto(request, code, subscriptionId) : showCode(request, code),
  },
  "redeem.into": {
    access: "everyone",
    run: (request, _target, code) => redeemInto(request, code, request.values[0]),
  },
  "redeem.new": {
    access: "everyone",
    form: (request, _target, code) => {
      const license = request.core.licenses.check(code);
      return {
        title: "New subscription",
        fields: [
          ask.text({
            id: "server",
            label: "ID of the server",
            hint: "The bots only work there. Open this in your server and it is filled in.",
            value: request.guildId,
            min: 17,
            max: 20,
          }),
          ask.pick({
            id: "owner",
            kind: "user",
            label: "Owner",
            hint: "Who manages the bots. You can redeem for someone else.",
            selected: request.userId,
          }),
          ask.note(
            `-# ${count(license.maxBotsPerUse, "bot")} for ${formatDuration(license.duration)}. This can't be undone.`,
          ),
        ],
      };
    },
    async submit(request, _target, { server, owner }, code) {
      request.requirePerson("owner");
      await request.wait();
      const { subscription, botIds, failed } = await request.core.licenses.redeemNew({
        ...{ code, guildId: server, ownerId: owner, ...request.by },
      });
      const note = withFailures(
        [
          "success",
          `${count(botIds.length, "music bot is", "music bots are")} ready`,
          "Invite them with “Invite bots”, then use `/play` in a voice channel.",
        ],
        failed,
      );
      if (request.core.access.levelOf(request.userId, subscription) === "none") {
        await request.show(
          message(
            card("success", text(`✅ **${note[1]}** for <@${owner}>. They got the invites.`)),
          ),
        );
        return;
      }
      await showSubscription(request, subscription, { note });
    },
  },
};
