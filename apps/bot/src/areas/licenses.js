/** For system owners: codes that customers redeem. */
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
import { calculateEndDate, formatDuration } from "@umc/core/utils/helpers.js";
import { requireDuration } from "@umc/core/services/SubscriptionService.js";
import { confirmed } from "../router.js";
import { back } from "./dashboard.js";
import { count } from "./shared.js";

const PAGE = 10;
const STATE = {
  active: ["🟢", "Can be redeemed"],
  used: ["⚫", "Used up"],
  expired: ["🔴", "Expired"],
  disabled: ["⚫", "Switched off"],
};

const worth = (license) =>
  `${count(license.maxBotsPerUse, "bot")} for ${formatDuration(license.duration)}`;

async function showLicenses(request, { page = 0, note } = {}) {
  const { core, icon } = request;
  const all = core.licenses.list();
  const list = paginate(all, page, PAGE);
  await request.show(
    message(
      card(
        "brand",
        text(
          `## ${icon("license")} Licences`,
          `-# ${all.filter((entry) => entry.status === "active").length} of ${all.length} can be redeemed`,
        ),
        text(
          list.items.length
            ? list.items.map(
                (entry) =>
                  `${STATE[entry.status][0]} \`${entry.code}\` · ${worth(entry)} · used ${entry.usedCount} of ${entry.maxUses}${entry.note ? `\n-# ${plain(entry.note, 60)}` : ""}`,
              )
            : "There are no codes yet.",
        ),
        select({
          id: "license.view",
          placeholder: "Open a code",
          options: list.items.map((entry) => ({
            value: entry.code,
            label: entry.code,
            description: `${STATE[entry.status][1]} · ${worth(entry)}`,
          })),
        }),
        pager({ id: "license.list", ...list }),
        row(
          button({ id: "license.create", label: "New code", emoji: icon("add"), style: "primary" }),
          back(request, "system.home", "System"),
        ),
      ),
    ),
    note,
  );
}

async function showLicense(request, code, note) {
  const { core, icon } = request;
  const license = core.licenses.get(code);
  const uses = core.licenses.usage(code, 8);
  const [sign, label] = STATE[license.status];
  await request.show(
    message(
      card(
        license.status === "active" ? "brand" : "muted",
        text(`## ${worth(license)}`, `\`\`\`\n${license.code}\n\`\`\``),
        text(
          `${sign} **${label}** · used ${license.usedCount} of ${license.maxUses}`,
          license.expiresAt && `**Redeem until:** ${timestamp(license.expiresAt, "D")}`,
          license.note && `**Note:** ${plain(license.note)}`,
          `-# Made ${timestamp(license.createdAt, "R")}${/^\d+$/.test(license.createdBy) ? ` by <@${license.createdBy}>` : ""}`,
        ),
        uses.length > 0 &&
          text(
            "**Used by**",
            ...uses.map(
              (use) =>
                `<@${use.beneficiaryId}> ${timestamp(use.createdAt, "R")}\n-# ${use.subscriptionId ?? "deleted subscription"}`,
            ),
          ),
        row(
          license.status === "active" &&
            button({
              id: `license.off:${license.code}`,
              label: "Switch off",
              emoji: icon("stop"),
            }),
          // A used code stays, because it says where a subscription came from.
          license.usedCount === 0 &&
            button({
              id: `license.delete:${license.code}`,
              label: "Delete",
              emoji: icon("remove"),
              style: "danger",
            }),
          back(request, "license.list", "Licences"),
        ),
      ),
    ),
    note,
  );
}

export const commands = [];

export const routes = {
  "license.list": {
    access: "system",
    run: (request, _target, page) => showLicenses(request, { page }),
  },
  "license.view": {
    access: "system",
    run: (request, _target, code) => showLicense(request, code ?? request.values[0]),
  },
  "license.create": {
    access: "system",
    form: () => ({
      title: "New code",
      fields: [
        ask.text({
          id: "duration",
          label: "Time it gives",
          hint: "For example 7d, 1mo or 1y",
          value: "1mo",
          max: 8,
        }),
        ask.text({ id: "bots", label: "Bots it gives", value: 1, max: 3 }),
        ask.text({
          id: "uses",
          label: "How often it can be used",
          hint: "Each person can use it once.",
          value: 1,
          max: 5,
        }),
        ask.text({
          id: "valid",
          label: "How long it can be redeemed",
          hint: "For example 30d. Empty means always.",
          required: false,
          max: 8,
        }),
        ask.text({
          id: "note",
          label: "Note",
          hint: "Only system owners see it.",
          required: false,
          max: 200,
        }),
      ],
    }),
    async submit(request, _target, { duration, bots, uses, valid, note }) {
      const license = request.core.licenses.create({
        ...{ duration, note, ...request.by },
        maxBotsPerUse: Number(bots),
        maxUses: Number(uses),
        expiresAt: valid ? calculateEndDate(requireDuration(valid)) : null,
      });
      await showLicense(request, license.code, ["success", "The code is ready"]);
    },
  },
  "license.off": {
    access: "system",
    async run(request, _target, code) {
      request.core.licenses.disable(code, request.by);
      await showLicense(request, code, ["success", "Nobody can redeem it any more"]);
    },
  },
  "license.delete": confirmed({
    access: "system",
    title: "Delete the code",
    question: "Nobody has used it. You can switch it off instead to keep it in the list.",
    confirm: "Yes, delete it",
    back: (request, _target, note, code) => showLicense(request, code, note),
    async run(request, _target, code) {
      request.core.licenses.remove(code, request.by);
      await showLicenses(request, { note: ["success", "The code was deleted"] });
    },
  }),
};
