import {
  SlashCommandBuilder,
  MessageFlags,
  ContainerBuilder,
  TextDisplayBuilder,
  Colors,
} from "discord.js";
import { CAPABILITIES } from "../../services/AuthorizationService.js";

export const data = new SlashCommandBuilder()
  .setName("system")
  .setDescription("Production system owner control surface")
  .addSubcommandGroup((group) =>
    group
      .setName("subscription")
      .setDescription("Manage subscriptions")
      .addSubcommand((subcommand) =>
        subcommand
          .setName("create")
          .setDescription("Create a subscription container")
          .addUserOption((option) =>
            option
              .setName("owner")
              .setDescription("Subscription owner")
              .setRequired(true),
          )
          .addStringOption((option) =>
            option
              .setName("guild")
              .setDescription("Home guild ID")
              .setRequired(true),
          )
          .addIntegerOption((option) =>
            option
              .setName("max_bots")
              .setDescription("Maximum bot capacity")
              .setMinValue(1)
              .setRequired(true),
          )
          .addStringOption((option) =>
            option
              .setName("starts_at")
              .setDescription("Subscription start time (ISO-8601)")
              .setRequired(true),
          )
          .addStringOption((option) =>
            option
              .setName("ends_at")
              .setDescription("Subscription end time (ISO-8601)")
              .setRequired(true),
          )
          .addStringOption((option) =>
            option
              .setName("prefix")
              .setDescription("Bot prefix")
              .setMaxLength(10),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("delete")
          .setDescription("Delete a subscription")
          .addStringOption((option) =>
            option
              .setName("subscription_id")
              .setDescription("Subscription ID")
              .setRequired(true),
          )
          .addStringOption((option) =>
            option
              .setName("confirm")
              .setDescription("Type the subscription ID to confirm")
              .setRequired(true),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("extend")
          .setDescription("Extend a subscription")
          .addStringOption((option) =>
            option
              .setName("subscription_id")
              .setDescription("Subscription ID")
              .setRequired(true),
          )
          .addStringOption((option) =>
            option
              .setName("duration")
              .setDescription("Duration to add")
              .setRequired(true),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("reduce")
          .setDescription("Reduce subscription remaining time")
          .addStringOption((option) =>
            option
              .setName("subscription_id")
              .setDescription("Subscription ID")
              .setRequired(true),
          )
          .addStringOption((option) =>
            option
              .setName("duration")
              .setDescription("Duration to subtract")
              .setRequired(true),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("freeze")
          .setDescription("Freeze a subscription")
          .addStringOption((option) =>
            option
              .setName("subscription_id")
              .setDescription("Subscription ID")
              .setRequired(true),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("unfreeze")
          .setDescription("Unfreeze a subscription")
          .addStringOption((option) =>
            option
              .setName("subscription_id")
              .setDescription("Subscription ID")
              .setRequired(true),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("cancel")
          .setDescription("Cancel a subscription")
          .addStringOption((option) =>
            option
              .setName("subscription_id")
              .setDescription("Subscription ID")
              .setRequired(true),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("restore")
          .setDescription("Restore a subscription")
          .addStringOption((option) =>
            option
              .setName("subscription_id")
              .setDescription("Subscription ID")
              .setRequired(true),
          )
          .addStringOption((option) =>
            option
              .setName("duration")
              .setDescription("Duration for expired subscription restore"),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("set-max-bots")
          .setDescription("Set maximum bot capacity")
          .addStringOption((option) =>
            option
              .setName("subscription_id")
              .setDescription("Subscription ID")
              .setRequired(true),
          )
          .addIntegerOption((option) =>
            option
              .setName("max_bots")
              .setDescription("New maximum bot capacity")
              .setRequired(true)
              .setMinValue(1),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("transfer-owner")
          .setDescription("Transfer subscription ownership")
          .addStringOption((option) =>
            option
              .setName("subscription_id")
              .setDescription("Subscription ID")
              .setRequired(true),
          )
          .addUserOption((option) =>
            option
              .setName("new_owner")
              .setDescription("New owner")
              .setRequired(true),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("add-admin")
          .setDescription("Add a subscription admin")
          .addStringOption((option) =>
            option
              .setName("subscription_id")
              .setDescription("Subscription ID")
              .setRequired(true),
          )
          .addUserOption((option) =>
            option
              .setName("user")
              .setDescription("User to add")
              .setRequired(true),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("remove-admin")
          .setDescription("Remove a subscription admin")
          .addStringOption((option) =>
            option
              .setName("subscription_id")
              .setDescription("Subscription ID")
              .setRequired(true),
          )
          .addUserOption((option) =>
            option
              .setName("user")
              .setDescription("User to remove")
              .setRequired(true),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("inspect")
          .setDescription("Inspect a subscription")
          .addStringOption((option) =>
            option
              .setName("subscription_id")
              .setDescription("Subscription ID")
              .setRequired(true),
          ),
      ),
  )
  .addSubcommandGroup((group) =>
    group
      .setName("license")
      .setDescription("Manage license codes")
      .addSubcommand((subcommand) =>
        subcommand
          .setName("create")
          .setDescription("Create a license code")
          .addStringOption((option) =>
            option
              .setName("duration")
              .setDescription("Duration specification")
              .setRequired(true),
          )
          .addIntegerOption((option) =>
            option
              .setName("max_uses")
              .setDescription("Maximum redemptions")
              .setMinValue(1)
              .setRequired(true),
          )
          .addIntegerOption((option) =>
            option
              .setName("max_bots")
              .setDescription("Maximum bots per redemption")
              .setMinValue(1)
              .setRequired(true),
          )
          .addStringOption((option) =>
            option.setName("note").setDescription("Operator note"),
          )
          .addStringOption((option) =>
            option
              .setName("expires_at")
              .setDescription("Optional absolute expiry timestamp (ISO-8601)"),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("disable")
          .setDescription("Disable a license code")
          .addStringOption((option) =>
            option
              .setName("code")
              .setDescription("License code")
              .setRequired(true),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("delete")
          .setDescription("Delete a license code")
          .addStringOption((option) =>
            option
              .setName("code")
              .setDescription("License code")
              .setRequired(true),
          )
          .addStringOption((option) =>
            option
              .setName("confirm")
              .setDescription("Type the license code to confirm")
              .setRequired(true),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("usage")
          .setDescription("View license usage")
          .addStringOption((option) =>
            option
              .setName("code")
              .setDescription("License code")
              .setRequired(true),
          )
          .addIntegerOption((option) =>
            option
              .setName("limit")
              .setDescription("Usage rows to return")
              .setMinValue(1)
              .setMaxValue(25),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("inspect")
          .setDescription("Inspect a license code")
          .addStringOption((option) =>
            option
              .setName("code")
              .setDescription("License code")
              .setRequired(true),
          ),
      ),
  );

export async function run({ interaction, client }) {
  const mainController = client.mainController;
  const group = interaction.options.getSubcommandGroup();
  const subcommand = interaction.options.getSubcommand();
  const requiredCapability =
    group === "subscription"
      ? CAPABILITIES.SYSTEM_SUBSCRIPTION_MANAGE
      : CAPABILITIES.SYSTEM_LICENSE_MANAGE;

  if (
    !(await mainController.authorizationService.requireSystemCapability(
      interaction,
      requiredCapability,
    ))
  ) {
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    if (group === "subscription") {
      await handleSubscriptionCommand(interaction, mainController, subcommand);
      return;
    }

    if (group === "license") {
      await handleLicenseCommand(interaction, mainController, subcommand);
      return;
    }

    await interaction.editReply("❌ Unsupported system command group.");
  } catch (error) {
    await interaction.editReply(`❌ ${error.message}`);
  }
}

async function handleSubscriptionCommand(
  interaction,
  mainController,
  subcommand,
) {
  const subscriptionId = interaction.options.getString("subscription_id");

  if (subcommand === "create") {
    const owner = interaction.options.getUser("owner", true);
    const guildId = interaction.options.getString("guild", true);
    const maxBots = interaction.options.getInteger("max_bots", true);
    const startsAt = interaction.options.getString("starts_at", true);
    const endsAt = interaction.options.getString("ends_at", true);
    const prefix = interaction.options.getString("prefix") || "";
    const subscription =
      await mainController.subscriptionService.createManagedSubscription({
        ownerUserId: owner.id,
        guildId,
        maxBots,
        startsAt,
        endsAt,
        prefix,
        actorUserId: interaction.user.id,
      });

    return interaction.editReply({
      components: [
        buildContainer(
          Colors.Green,
          "Subscription Created",
          formatSubscriptionSummary(subscription),
        ),
      ],
      flags: MessageFlags.IsComponentsV2,
    });
  }

  if (subcommand === "delete") {
    const confirm = interaction.options.getString("confirm", true);
    if (confirm !== subscriptionId) {
      throw new Error("Confirmation mismatch. Type the subscription ID exactly.");
    }

    const deleted =
      await mainController.subscriptionService.deleteManagedSubscription({
        subscriptionId,
        actorUserId: interaction.user.id,
      });
    return interaction.editReply(
      `✅ Deleted subscription \`${deleted.id}\` and deprovisioned ${deleted.bots?.length || 0} bot(s).`,
    );
  }

  if (subcommand === "extend") {
    const duration = interaction.options.getString("duration", true);
    const subscription =
      await mainController.subscriptionService.extendManagedSubscription({
        subscriptionId,
        duration,
      });
    return replySubscription(interaction, "Subscription Extended", subscription);
  }

  if (subcommand === "reduce") {
    const duration = interaction.options.getString("duration", true);
    const subscription =
      await mainController.subscriptionService.reduceManagedSubscription({
        subscriptionId,
        duration,
      });
    return replySubscription(interaction, "Subscription Reduced", subscription);
  }

  if (subcommand === "freeze") {
    await mainController.subscriptionService.freezeManagedSubscription({
      subscriptionId,
    });
    const subscription = await mainController.subscriptionManager.getSubscription(
      subscriptionId,
    );
    return replySubscription(interaction, "Subscription Frozen", subscription);
  }

  if (subcommand === "unfreeze") {
    await mainController.subscriptionService.unfreezeManagedSubscription({
      subscriptionId,
    });
    const subscription = await mainController.subscriptionManager.getSubscription(
      subscriptionId,
    );
    return replySubscription(interaction, "Subscription Unfrozen", subscription);
  }

  if (subcommand === "cancel") {
    await mainController.subscriptionService.cancelManagedSubscription({
      subscriptionId,
    });
    const subscription = await mainController.subscriptionManager.getSubscription(
      subscriptionId,
    );
    return replySubscription(interaction, "Subscription Cancelled", subscription);
  }

  if (subcommand === "restore") {
    const duration = interaction.options.getString("duration");
    const subscription =
      await mainController.subscriptionService.restoreManagedSubscription({
        subscriptionId,
        duration,
      });
    return replySubscription(interaction, "Subscription Restored", subscription);
  }

  if (subcommand === "set-max-bots") {
    const maxBots = interaction.options.getInteger("max_bots", true);
    const subscription = await mainController.subscriptionService.setManagedMaxBots({
      subscriptionId,
      maxBots,
    });
    return replySubscription(
      interaction,
      "Subscription Capacity Updated",
      subscription,
    );
  }

  if (subcommand === "transfer-owner") {
    const newOwner = interaction.options.getUser("new_owner", true);
    const subscription =
      await mainController.subscriptionService.transferManagedOwnership({
        subscriptionId,
        newOwnerUserId: newOwner.id,
        actorUserId: interaction.user.id,
      });
    return replySubscription(
      interaction,
      "Subscription Ownership Updated",
      subscription,
    );
  }

  if (subcommand === "add-admin") {
    const user = interaction.options.getUser("user", true);
    const inspection = await mainController.subscriptionService.addManagedAdmin({
      subscriptionId,
      userId: user.id,
      actorUserId: interaction.user.id,
    });
    return replyInspection(interaction, "Subscription Admin Added", inspection);
  }

  if (subcommand === "remove-admin") {
    const user = interaction.options.getUser("user", true);
    const inspection =
      await mainController.subscriptionService.removeManagedAdmin({
        subscriptionId,
        userId: user.id,
        actorUserId: interaction.user.id,
      });
    return replyInspection(interaction, "Subscription Admin Removed", inspection);
  }

  if (subcommand === "inspect") {
    const inspection =
      await mainController.subscriptionService.inspectSubscription(
        subscriptionId,
      );
    return replyInspection(interaction, "Subscription Inspection", inspection);
  }
}

async function handleLicenseCommand(interaction, mainController, subcommand) {
  const code = interaction.options.getString("code");

  if (subcommand === "create") {
    const duration = interaction.options.getString("duration", true);
    const maxUses = interaction.options.getInteger("max_uses", true);
    const maxBots = interaction.options.getInteger("max_bots", true);
    const note = interaction.options.getString("note") || "";
    const expiresAt = interaction.options.getString("expires_at");
    const license = await mainController.licenseService.createManagedCode({
      duration,
      maxUses,
      maxBots,
      note,
      expiresAt,
      actorUserId: interaction.user.id,
    });
    return replyLicense(interaction, "License Created", license);
  }

  if (subcommand === "disable") {
    const license = await mainController.licenseService.disableManagedCode({
      code,
      actorUserId: interaction.user.id,
    });
    return replyLicense(interaction, "License Disabled", license);
  }

  if (subcommand === "delete") {
    const confirm = interaction.options.getString("confirm", true);
    if (confirm !== code) {
      throw new Error("Confirmation mismatch. Type the license code exactly.");
    }

    const deleted = await mainController.licenseService.deleteManagedCode({
      code,
      actorUserId: interaction.user.id,
    });
    return interaction.editReply(
      `✅ Deleted license \`${deleted.code}\` (${deleted.duration}).`,
    );
  }

  if (subcommand === "inspect") {
    const license = await mainController.licenseService.inspectCode(code);
    return replyLicense(interaction, "License Inspection", license);
  }

  if (subcommand === "usage") {
    const limit = interaction.options.getInteger("limit") || 10;
    const { license, usage } = await mainController.licenseService.getUsageByCode(
      code,
      limit,
    );
    const usageContent =
      usage.length === 0
        ? "No usage rows found."
        : usage
            .map((row) => {
              const beneficiary = row.beneficiary_user_id || "unknown";
              const subscription = row.subscription_id || "n/a";
              return `• \`${row.created_at}\` beneficiary=\`${beneficiary}\` subscription=\`${subscription}\` operation=\`${row.operation}\``;
            })
            .join("\n");

    return interaction.editReply({
      components: [
        buildContainer(
          Colors.Blurple,
          `License Usage: ${license.code}`,
          `${formatLicenseSummary(license)}\n\n### Usage\n${usageContent}`,
        ),
      ],
      flags: MessageFlags.IsComponentsV2,
    });
  }
}

function replySubscription(interaction, title, subscription) {
  return interaction.editReply({
    components: [
      buildContainer(Colors.Green, title, formatSubscriptionSummary(subscription)),
    ],
    flags: MessageFlags.IsComponentsV2,
  });
}

function replyInspection(interaction, title, inspection) {
  const admins =
    inspection.admins.length === 0
      ? "None"
      : inspection.admins.map((row) => `<@${row.user_id}>`).join(", ");
  const content =
    `${formatSubscriptionSummary(inspection.subscription)}\n\n` +
    `### Admins\n${admins}`;

  return interaction.editReply({
    components: [buildContainer(Colors.Blurple, title, content)],
    flags: MessageFlags.IsComponentsV2,
  });
}

function replyLicense(interaction, title, license) {
  return interaction.editReply({
    components: [
      buildContainer(Colors.Green, title, formatLicenseSummary(license)),
    ],
    flags: MessageFlags.IsComponentsV2,
  });
}

function buildContainer(color, title, body) {
  return new ContainerBuilder()
    .setAccentColor(color)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`## ${title}`),
      new TextDisplayBuilder().setContent(body),
    );
}

function formatSubscriptionSummary(subscription) {
  const botCount = (subscription.bots || []).length || (subscription.botId ? 1 : 0);
  const endDate = subscription.end_date || subscription.endDate;
  return (
    `**ID:** \`${subscription.id}\`\n` +
    `**Owner:** <@${subscription.owner_id || subscription.ownerId}>\n` +
    `**Guild:** \`${subscription.server_id || subscription.serverId}\`\n` +
    `**Status:** \`${subscription.status}\`\n` +
    `**Bots:** \`${botCount}/${subscription.max_bots ?? subscription.maxBots ?? 1}\`\n` +
    `**Prefix:** \`${subscription.prefix || ""}\`\n` +
    `**Ends At:** \`${endDate}\``
  );
}

function formatLicenseSummary(license) {
  return (
    `**Code:** \`${license.code}\`\n` +
    `**Duration:** \`${license.duration}\`\n` +
    `**Status:** \`${license.status}\`\n` +
    `**Usage:** \`${license.usedCount}/${license.maxUses}\`\n` +
    `**Max Bots/Use:** \`${license.maxBotsPerUse}\`\n` +
    `**Created By:** <@${license.createdBy}>\n` +
    `**Expires At:** \`${license.expiresAt || "never"}\`\n` +
    `**Note:** ${license.note || "None"}`
  );
}
