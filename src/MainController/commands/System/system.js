import {
  SlashCommandBuilder,
  MessageFlags,
  ContainerBuilder,
  TextDisplayBuilder,
  Colors,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ActionRowBuilder,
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
  )
  .addSubcommandGroup((group) =>
    group
      .setName("token")
      .setDescription("Manage token lifecycle state")
      .addSubcommand((subcommand) =>
        subcommand
          .setName("add")
          .setDescription("Add a token securely through a modal"),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("remove")
          .setDescription("Remove an unassigned token from the pool")
          .addStringOption((option) =>
            option
              .setName("token_id")
              .setDescription("Token database ID or client ID")
              .setRequired(true),
          )
          .addStringOption((option) =>
            option
              .setName("confirm")
              .setDescription("Type the same token ID/client ID to confirm")
              .setRequired(true),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("replace")
          .setDescription("Replace a stored token secret securely")
          .addStringOption((option) =>
            option
              .setName("token_id")
              .setDescription("Token database ID or client ID")
              .setRequired(true),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("rotate")
          .setDescription("Rotate a token secret and restart the assigned bot")
          .addStringOption((option) =>
            option
              .setName("token_id")
              .setDescription("Token database ID or client ID")
              .setRequired(true),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("swap")
          .setDescription("Swap two token assignments")
          .addStringOption((option) =>
            option
              .setName("first_token_id")
              .setDescription("First token database ID or client ID")
              .setRequired(true),
          )
          .addStringOption((option) =>
            option
              .setName("second_token_id")
              .setDescription("Second token database ID or client ID")
              .setRequired(true),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("reassign")
          .setDescription("Force reassign a token to another bot")
          .addStringOption((option) =>
            option
              .setName("token_id")
              .setDescription("Token database ID or client ID")
              .setRequired(true),
          )
          .addStringOption((option) =>
            option
              .setName("bot_id")
              .setDescription("Target bot ID")
              .setRequired(true),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("set-state")
          .setDescription("Change token state")
          .addStringOption((option) =>
            option
              .setName("token_id")
              .setDescription("Token database ID or client ID")
              .setRequired(true),
          )
          .addStringOption((option) =>
            option
              .setName("state")
              .setDescription("Desired token state")
              .setRequired(true)
              .addChoices(
                { name: "Active", value: "active" },
                { name: "Broken", value: "broken" },
                { name: "Disabled", value: "disabled" },
              ),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("revoke")
          .setDescription("Revoke a token permanently")
          .addStringOption((option) =>
            option
              .setName("token_id")
              .setDescription("Token database ID or client ID")
              .setRequired(true),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("pool-health")
          .setDescription("Inspect token pool health and integrity"),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("inspect")
          .setDescription("Inspect a token")
          .addStringOption((option) =>
            option
              .setName("token_id")
              .setDescription("Token database ID or client ID")
              .setRequired(true),
          ),
      ),
  )
  .addSubcommandGroup((group) =>
    group
      .setName("bot")
      .setDescription("Manage bot runtime instances")
      .addSubcommand((subcommand) =>
        subcommand
          .setName("inspect")
          .setDescription("Inspect a bot instance")
          .addStringOption((option) =>
            option
              .setName("bot_id")
              .setDescription("Bot ID")
              .setRequired(true),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("create")
          .setDescription("Provision bot instances into a subscription")
          .addStringOption((option) =>
            option
              .setName("subscription_id")
              .setDescription("Subscription ID")
              .setRequired(true),
          )
          .addIntegerOption((option) =>
            option
              .setName("quantity")
              .setDescription("Number of bots to provision")
              .setMinValue(1)
              .setMaxValue(25),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("destroy")
          .setDescription("Destroy a bot instance and release its token")
          .addStringOption((option) =>
            option
              .setName("bot_id")
              .setDescription("Bot ID")
              .setRequired(true),
          )
          .addStringOption((option) =>
            option
              .setName("confirm")
              .setDescription("Type the bot ID to confirm")
              .setRequired(true),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("start")
          .setDescription("Start a bot instance")
          .addStringOption((option) =>
            option
              .setName("bot_id")
              .setDescription("Bot ID")
              .setRequired(true),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("stop")
          .setDescription("Stop a bot instance")
          .addStringOption((option) =>
            option
              .setName("bot_id")
              .setDescription("Bot ID")
              .setRequired(true),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("restart")
          .setDescription("Restart a bot instance")
          .addStringOption((option) =>
            option
              .setName("bot_id")
              .setDescription("Bot ID")
              .setRequired(true),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("force-kill")
          .setDescription("Force kill a bot runtime without subscription guards")
          .addStringOption((option) =>
            option
              .setName("bot_id")
              .setDescription("Bot ID")
              .setRequired(true),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("move")
          .setDescription("Move a bot into another subscription")
          .addStringOption((option) =>
            option
              .setName("bot_id")
              .setDescription("Bot ID")
              .setRequired(true),
          )
          .addStringOption((option) =>
            option
              .setName("subscription_id")
              .setDescription("Target subscription ID")
              .setRequired(true),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("replace")
          .setDescription("Replace a bot identity with another bot ID")
          .addStringOption((option) =>
            option
              .setName("bot_id")
              .setDescription("Current bot ID")
              .setRequired(true),
          )
          .addStringOption((option) =>
            option
              .setName("replacement_bot_id")
              .setDescription("Replacement bot ID")
              .setRequired(true),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("swap-identities")
          .setDescription("Swap two bot identities")
          .addStringOption((option) =>
            option
              .setName("first_bot_id")
              .setDescription("First bot ID")
              .setRequired(true),
          )
          .addStringOption((option) =>
            option
              .setName("second_bot_id")
              .setDescription("Second bot ID")
              .setRequired(true),
          ),
      ),
  )
  .addSubcommandGroup((group) =>
    group
      .setName("profile")
      .setDescription("Manage bot profiles")
      .addSubcommand((subcommand) =>
        subcommand
          .setName("inspect")
          .setDescription("Inspect a bot profile")
          .addStringOption((option) =>
            option
              .setName("bot_id")
              .setDescription("Bot ID")
              .setRequired(true),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("update")
          .setDescription("Update profile fields for a bot")
          .addStringOption((option) =>
            option
              .setName("bot_id")
              .setDescription("Bot ID")
              .setRequired(true),
          )
          .addStringOption((option) =>
            option.setName("name").setDescription("Display name"),
          )
          .addStringOption((option) =>
            option.setName("avatar_url").setDescription("Avatar URL"),
          )
          .addStringOption((option) =>
            option.setName("banner_url").setDescription("Banner URL"),
          )
          .addStringOption((option) =>
            option.setName("status_text").setDescription("Status text"),
          )
          .addStringOption((option) =>
            option.setName("activity").setDescription("Activity text"),
          )
          .addStringOption((option) =>
            option
              .setName("perm_channel_id")
              .setDescription("Permanent voice channel ID"),
          )
          .addStringOption((option) =>
            option
              .setName("temp_channel_id")
              .setDescription("Temporary voice channel ID"),
          )
          .addStringOption((option) =>
            option
              .setName("control_panel_image_url")
              .setDescription("Control panel image URL"),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("clear")
          .setDescription("Clear profile fields to NULL")
          .addStringOption((option) =>
            option
              .setName("bot_id")
              .setDescription("Bot ID")
              .setRequired(true),
          )
          .addStringOption((option) =>
            option
              .setName("fields")
              .setDescription("Comma-separated fields to clear")
              .setRequired(true),
          ),
      ),
  )
  .addSubcommandGroup((group) =>
    group
      .setName("audit")
      .setDescription("Inspect audit logs")
      .addSubcommand((subcommand) =>
        subcommand
          .setName("recent")
          .setDescription("Show recent audit log entries")
          .addIntegerOption((option) =>
            option
              .setName("limit")
              .setDescription("Number of entries")
              .setMinValue(1)
              .setMaxValue(25),
          )
          .addStringOption((option) =>
            option
              .setName("category")
              .setDescription("Optional category filter"),
          ),
      ),
  )
  .addSubcommandGroup((group) =>
    group
      .setName("notifications")
      .setDescription("Inspect and manage persisted notifications")
      .addSubcommand((subcommand) =>
        subcommand
          .setName("list")
          .setDescription("Show recent notifications")
          .addIntegerOption((option) =>
            option
              .setName("limit")
              .setDescription("Number of entries")
              .setMinValue(1)
              .setMaxValue(25),
          )
          .addStringOption((option) =>
            option
              .setName("type")
              .setDescription("Optional notification type filter"),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("clear")
          .setDescription("Clear persisted notifications")
          .addStringOption((option) =>
            option
              .setName("type")
              .setDescription("Optional notification type filter"),
          ),
      ),
  )
  .addSubcommandGroup((group) =>
    group
      .setName("system")
      .setDescription("Inspect live system state")
      .addSubcommand((subcommand) =>
        subcommand
          .setName("stats")
          .setDescription("Show live system statistics"),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("validate")
          .setDescription("Run integrity validation against the live database"),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("reset")
          .setDescription("Execute a scoped operational reset with a backup")
          .addStringOption((option) =>
            option
              .setName("scope")
              .setDescription("Reset scope")
              .setRequired(true)
              .addChoices(
                { name: "All", value: "all" },
                { name: "Subscriptions", value: "subscriptions" },
                { name: "Tokens", value: "tokens" },
                { name: "Licenses", value: "licenses" },
                { name: "Notifications", value: "notifications" },
                { name: "Audit", value: "audit" },
              ),
          )
          .addStringOption((option) =>
            option
              .setName("confirm")
              .setDescription("Type RESET <scope> to confirm")
              .setRequired(true),
          ),
      ),
  );

export async function run({ interaction, client }) {
  const mainController = client.mainController;
  const group = interaction.options.getSubcommandGroup();
  const subcommand = interaction.options.getSubcommand();
  const requiredCapability = getRequiredCapability(group, subcommand);

  if (
    !(await mainController.authorizationService.requireSystemCapability(
      interaction,
      requiredCapability,
    ))
  ) {
    return;
  }

  const opensModal =
    group === "token" &&
    ["add", "replace", "rotate"].includes(subcommand);

  if (!opensModal) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  }

  try {
    if (group === "subscription") {
      await handleSubscriptionCommand(interaction, mainController, subcommand);
      return;
    }

    if (group === "license") {
      await handleLicenseCommand(interaction, mainController, subcommand);
      return;
    }

    if (group === "token") {
      await handleTokenCommand(interaction, mainController, subcommand);
      return;
    }

    if (group === "bot") {
      await handleBotCommand(interaction, mainController, subcommand);
      return;
    }

    if (group === "profile") {
      await handleProfileCommand(interaction, mainController, subcommand);
      return;
    }

    if (group === "audit") {
      await handleAuditCommand(interaction, mainController, subcommand);
      return;
    }

    if (group === "notifications") {
      await handleNotificationsCommand(interaction, mainController, subcommand);
      return;
    }

    if (group === "system") {
      await handleSystemCommand(interaction, mainController, subcommand);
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

async function handleTokenCommand(interaction, mainController, subcommand) {
  const tokenSelector = interaction.options.getString("token_id");

  if (subcommand === "inspect") {
    const token = await mainController.tokenLifecycleService.inspectToken(
      tokenSelector,
    );
    return replyToken(interaction, "Token Inspection", token);
  }

  if (subcommand === "add") {
    return interaction.showModal(buildTokenSecretModal("modal_token_add", {
      title: "Add Bot Token to Stock",
      notes: true,
    }));
  }

  if (subcommand === "pool-health") {
    const pool = await mainController.tokenLifecycleService.getPoolHealth();
    const states =
      pool.stateCounts.length === 0
        ? "No token rows found."
        : pool.stateCounts
            .map((row) => `• \`${row.status}\`: ${row.count}`)
            .join("\n");
    const issues =
      pool.integrity.issues.length === 0
        ? "No integrity violations detected."
        : pool.integrity.issues
            .map((issue) => `• \`${issue.type}\`: ${issue.count}`)
            .join("\n");

    return interaction.editReply({
      components: [
        buildContainer(
          Colors.Blurple,
          "Token Pool Health",
          `### Stock\n` +
            `**Total:** \`${pool.stock.total}\`\n` +
            `**Available:** \`${pool.stock.available}\`\n` +
            `**Assigned:** \`${pool.stock.used}\`\n\n` +
            `### States\n${states}\n\n### Integrity\n${issues}`,
        ),
      ],
      flags: MessageFlags.IsComponentsV2,
    });
  }

  if (subcommand === "remove") {
    const confirm = interaction.options.getString("confirm", true);
    if (confirm !== tokenSelector) {
      throw new Error("Confirmation mismatch. Type the same token selector.");
    }

    const removed = await mainController.tokenLifecycleService.removeToken({
      tokenSelector,
      actorUserId: interaction.user.id,
    });
    return interaction.editReply(
      `✅ Removed token \`${removed.client_id}\` (#${removed.id}).`,
    );
  }

  if (subcommand === "replace") {
    const token = await mainController.tokenLifecycleService.inspectToken(
      tokenSelector,
    );
    return interaction.showModal(
      buildTokenSecretModal(`modal_token_replace_${token.client_id}`, {
        title: `Replace Token ${token.client_id}`,
      }),
    );
  }

  if (subcommand === "set-state") {
    const state = interaction.options.getString("state", true);
    const token = await mainController.tokenLifecycleService.setTokenState({
      tokenSelector,
      state,
      actorUserId: interaction.user.id,
    });
    return replyToken(interaction, "Token State Updated", token);
  }

  if (subcommand === "revoke") {
    const token = await mainController.tokenLifecycleService.revokeToken({
      tokenSelector,
      actorUserId: interaction.user.id,
    });
    return replyToken(interaction, "Token Revoked", token);
  }

  if (subcommand === "rotate") {
    const token = await mainController.tokenLifecycleService.inspectToken(
      tokenSelector,
    );
    return interaction.showModal(
      buildTokenSecretModal(`modal_token_rotate_${token.client_id}`, {
        title: `Rotate Token ${token.client_id}`,
      }),
    );
  }

  if (subcommand === "reassign") {
    const botId = interaction.options.getString("bot_id", true);
    const token = await mainController.tokenLifecycleService.reassignToken({
      tokenSelector,
      botId,
      actorUserId: interaction.user.id,
    });
    return replyToken(interaction, "Token Reassigned", token);
  }

  if (subcommand === "swap") {
    const firstTokenSelector = interaction.options.getString(
      "first_token_id",
      true,
    );
    const secondTokenSelector = interaction.options.getString(
      "second_token_id",
      true,
    );
    const result = await mainController.tokenLifecycleService.swapTokens({
      firstTokenSelector,
      secondTokenSelector,
      actorUserId: interaction.user.id,
    });

    return interaction.editReply({
      components: [
        buildContainer(
          Colors.Green,
          "Tokens Swapped",
          `${formatTokenSummary(result.firstToken)}\n\n${formatTokenSummary(result.secondToken)}`,
        ),
      ],
      flags: MessageFlags.IsComponentsV2,
    });
  }
}

async function handleBotCommand(interaction, mainController, subcommand) {
  const botId = interaction.options.getString("bot_id");

  if (subcommand === "inspect") {
    const inspection = await mainController.botControlService.inspectBot(botId);
    return replyBot(interaction, "Bot Inspection", inspection);
  }

  if (subcommand === "create") {
    const subscriptionId = interaction.options.getString("subscription_id", true);
    const quantity = interaction.options.getInteger("quantity") || 1;
    const result = await mainController.botControlService.createBot({
      subscriptionId,
      quantity,
      actorUserId: interaction.user.id,
    });

    return interaction.editReply({
      components: [
        buildContainer(
          Colors.Green,
          "Bot Instances Created",
          `**Subscription:** \`${result.subscription.id}\`\n` +
            `**Created:** \`${result.botIds.length}\`\n` +
            `**Bot IDs:** ${result.botIds.map((value) => `\`${value}\``).join(", ")}`,
        ),
      ],
      flags: MessageFlags.IsComponentsV2,
    });
  }

  if (subcommand === "destroy") {
    const confirm = interaction.options.getString("confirm", true);
    if (confirm !== botId) {
      throw new Error("Confirmation mismatch. Type the bot ID exactly.");
    }

    const result = await mainController.botControlService.destroyBot({
      botId,
      actorUserId: interaction.user.id,
    });
    return interaction.editReply(
      `✅ Destroyed bot \`${result.botId}\` from subscription \`${result.subscriptionId}\`.`,
    );
  }

  if (subcommand === "start") {
    const inspection = await mainController.botControlService.startBot({
      botId,
      actorUserId: interaction.user.id,
    });
    return replyBot(interaction, "Bot Started", inspection);
  }

  if (subcommand === "stop") {
    const inspection = await mainController.botControlService.stopBot({
      botId,
      actorUserId: interaction.user.id,
    });
    return replyBot(interaction, "Bot Stopped", inspection);
  }

  if (subcommand === "restart") {
    const inspection = await mainController.botControlService.restartBot({
      botId,
      actorUserId: interaction.user.id,
    });
    return replyBot(interaction, "Bot Restarted", inspection);
  }

  if (subcommand === "force-kill") {
    const inspection = await mainController.botControlService.stopBot({
      botId,
      actorUserId: interaction.user.id,
      force: true,
    });
    return replyBot(interaction, "Bot Force Killed", inspection);
  }

  if (subcommand === "move") {
    const targetSubscriptionId = interaction.options.getString(
      "subscription_id",
      true,
    );
    const inspection = await mainController.botControlService.moveBot({
      botId,
      targetSubscriptionId,
      actorUserId: interaction.user.id,
    });
    return replyBot(interaction, "Bot Moved", inspection);
  }

  if (subcommand === "replace") {
    const replacementBotId = interaction.options.getString(
      "replacement_bot_id",
      true,
    );
    const inspection =
      await mainController.botControlService.replaceBotIdentity({
        botId,
        replacementBotId,
        actorUserId: interaction.user.id,
      });
    return replyBot(interaction, "Bot Identity Replaced", inspection);
  }

  if (subcommand === "swap-identities") {
    const firstBotId = interaction.options.getString("first_bot_id", true);
    const secondBotId = interaction.options.getString("second_bot_id", true);
    const result = await mainController.botControlService.swapBotIdentities({
      firstBotId,
      secondBotId,
      actorUserId: interaction.user.id,
    });

    return interaction.editReply({
      components: [
        buildContainer(
          Colors.Green,
          "Bot Identities Swapped",
          `${formatBotSummary(result.first)}\n\n${formatBotSummary(result.second)}`,
        ),
      ],
      flags: MessageFlags.IsComponentsV2,
    });
  }
}

async function handleProfileCommand(interaction, mainController, subcommand) {
  const botId = interaction.options.getString("bot_id", true);

  if (subcommand === "inspect") {
    const inspection = await mainController.profileService.inspectManagedProfile(
      botId,
    );
    return replyProfile(interaction, "Profile Inspection", inspection);
  }

  if (subcommand === "update") {
    const inspection = await mainController.profileService.updateManagedProfile({
      botId,
      actorUserId: interaction.user.id,
      patch: {
        name: interaction.options.getString("name") ?? undefined,
        avatarUrl: interaction.options.getString("avatar_url") ?? undefined,
        bannerUrl: interaction.options.getString("banner_url") ?? undefined,
        statusText: interaction.options.getString("status_text") ?? undefined,
        activity: interaction.options.getString("activity") ?? undefined,
        permChannelId:
          interaction.options.getString("perm_channel_id") ?? undefined,
        tempChannelId:
          interaction.options.getString("temp_channel_id") ?? undefined,
        controlPanelImageUrl:
          interaction.options.getString("control_panel_image_url") ?? undefined,
      },
    });
    return replyProfile(interaction, "Profile Updated", inspection);
  }

  if (subcommand === "clear") {
    const fields = interaction.options
      .getString("fields", true)
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);

    const fieldMap = {
      name: "name",
      avatar_url: "avatarUrl",
      banner_url: "bannerUrl",
      status_text: "statusText",
      activity: "activity",
      perm_channel_id: "permChannelId",
      temp_channel_id: "tempChannelId",
      control_panel_image_url: "controlPanelImageUrl",
    };

    const normalizedFields = fields.map((field) => {
      if (!fieldMap[field]) {
        throw new Error(`Unsupported profile field: ${field}`);
      }

      return fieldMap[field];
    });

    const inspection = await mainController.profileService.clearManagedProfileFields(
      {
        botId,
        fields: normalizedFields,
        actorUserId: interaction.user.id,
      },
    );
    return replyProfile(interaction, "Profile Fields Cleared", inspection);
  }
}

async function handleAuditCommand(interaction, mainController, subcommand) {
  if (subcommand !== "recent") {
    return;
  }

  const limit = interaction.options.getInteger("limit") || 10;
  const category = interaction.options.getString("category");
  const entries = await mainController.systemControlService.listAuditLogs({
    limit,
    category,
  });
  const content =
    entries.length === 0
      ? "No audit entries found."
      : entries
          .map((entry) => {
            const target =
              entry.target_id ||
              entry.bot_id ||
              entry.subscription_id ||
              entry.license_code ||
              "system";
            return `• \`${entry.timestamp}\` \`${entry.status}\` ${entry.action} → \`${target}\``;
          })
          .join("\n");

  return interaction.editReply({
    components: [
      buildContainer(Colors.Blurple, "Recent Audit Logs", content),
    ],
    flags: MessageFlags.IsComponentsV2,
  });
}

async function handleNotificationsCommand(
  interaction,
  mainController,
  subcommand,
) {
  if (subcommand === "list") {
    const limit = interaction.options.getInteger("limit") || 10;
    const type = interaction.options.getString("type");
    const entries =
      await mainController.systemControlService.listNotifications({
        limit,
        type,
      });
    const content =
      entries.length === 0
        ? "No notifications found."
        : entries
            .map((entry) => {
              const target = entry.bot_id || entry.subscription_id || entry.user_id;
              return `• \`${entry.created_at}\` \`${entry.type}\` status=\`${entry.status || "sent"}\` target=\`${target || "system"}\``;
            })
            .join("\n");

    return interaction.editReply({
      components: [
        buildContainer(Colors.Blurple, "Recent Notifications", content),
      ],
      flags: MessageFlags.IsComponentsV2,
    });
  }

  if (subcommand === "clear") {
    const type = interaction.options.getString("type");
    const cleared = await mainController.systemControlService.clearNotifications(
      {
        type,
        actorUserId: interaction.user.id,
      },
    );
    return interaction.editReply(
      `✅ Cleared \`${cleared}\` notification row(s)${type ? ` for type \`${type}\`` : ""}.`,
    );
  }
}

async function handleSystemCommand(interaction, mainController, subcommand) {
  if (subcommand === "stats") {
    const stats = await mainController.systemControlService.getLiveStats();
    const tokenStates =
      stats.tokens.stateCounts.length === 0
        ? "No token rows found."
        : stats.tokens.stateCounts
            .map((row) => `• \`${row.status}\`: ${row.count}`)
            .join("\n");
    const integrity =
      stats.tokens.integrity.issues.length === 0
        ? "No integrity violations detected."
        : stats.tokens.integrity.issues
            .map((issue) => `• \`${issue.type}\`: ${issue.count}`)
            .join("\n");

    return interaction.editReply({
      components: [
        buildContainer(
          Colors.Blurple,
          "Live System Stats",
          `### Subscriptions\n` +
            `**Active:** \`${stats.subscriptions.active}\`\n` +
            `**Expired:** \`${stats.subscriptions.expired}\`\n\n` +
            `### Bots\n` +
            `**Tracked:** \`${stats.bots.total}\`\n` +
            `**Online:** \`${stats.bots.online}\`\n` +
            `**Offline:** \`${stats.bots.offline}\`\n\n` +
            `### Tokens\n` +
            `**Total:** \`${stats.tokens.stock.total}\`\n` +
            `**Available:** \`${stats.tokens.stock.available}\`\n` +
            `**Assigned:** \`${stats.tokens.stock.used}\`\n\n` +
            `### Token States\n${tokenStates}\n\n### Integrity\n${integrity}`,
        ),
      ],
      flags: MessageFlags.IsComponentsV2,
    });
  }

  if (subcommand === "validate") {
    const report = await mainController.systemControlService.getValidationReport();
    const content = report.ok
      ? "No integrity violations detected."
      : report.issues
          .map((issue) => {
            const sample =
              issue.samples?.[0]
                ? ` sample=\`${JSON.stringify(issue.samples[0])}\``
                : "";
            return `• \`${issue.type}\`: ${issue.count}${sample}`;
          })
          .join("\n");

    return interaction.editReply({
      components: [
        buildContainer(
          report.ok ? Colors.Green : Colors.Orange,
          "Integrity Validation",
          content,
        ),
      ],
      flags: MessageFlags.IsComponentsV2,
    });
  }

  if (subcommand === "reset") {
    const scope = interaction.options.getString("scope", true);
    const confirm = interaction.options.getString("confirm", true);
    const expectedConfirmation = `RESET ${scope}`;
    if (confirm !== expectedConfirmation) {
      throw new Error(
        `Confirmation mismatch. Type \`${expectedConfirmation}\` exactly.`,
      );
    }

    const result = await mainController.systemControlService.resetScope({
      scope,
      actorUserId: interaction.user.id,
    });
    const changes =
      result.changes.length === 0
        ? "No rows changed."
        : result.changes
            .map((entry) => `• \`${entry.name}\`: ${entry.count}`)
            .join("\n");

    return interaction.editReply({
      components: [
        buildContainer(
          Colors.Orange,
          "System Reset Executed",
          `**Scope:** \`${result.scope}\`\n` +
            `**Stopped Bots:** \`${result.stoppedBots}\`\n` +
            `**Backup:** \`${result.backupPath}\`\n\n` +
            `### Changes\n${changes}`,
        ),
      ],
      flags: MessageFlags.IsComponentsV2,
    });
  }
}

function getRequiredCapability(group, subcommand) {
  if (group === "system" && subcommand === "reset") {
    return CAPABILITIES.SYSTEM_RESET_EXECUTE;
  }

  const capabilityByGroup = {
    subscription: CAPABILITIES.SYSTEM_SUBSCRIPTION_MANAGE,
    license: CAPABILITIES.SYSTEM_LICENSE_MANAGE,
    token: CAPABILITIES.SYSTEM_TOKEN_MANAGE,
    bot: CAPABILITIES.SYSTEM_BOT_MANAGE,
    profile: CAPABILITIES.SYSTEM_PROFILE_MANAGE,
    audit: CAPABILITIES.SYSTEM_AUDIT_READ,
    notifications: CAPABILITIES.SYSTEM_NOTIFICATIONS_MANAGE,
    system: CAPABILITIES.SYSTEM_SETTINGS_MANAGE,
  };

  return capabilityByGroup[group];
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

function replyToken(interaction, title, token) {
  return interaction.editReply({
    components: [buildContainer(Colors.Green, title, formatTokenSummary(token))],
    flags: MessageFlags.IsComponentsV2,
  });
}

function replyBot(interaction, title, inspection) {
  return interaction.editReply({
    components: [buildContainer(Colors.Green, title, formatBotSummary(inspection))],
    flags: MessageFlags.IsComponentsV2,
  });
}

function replyProfile(interaction, title, inspection) {
  return interaction.editReply({
    components: [
      buildContainer(Colors.Green, title, formatProfileSummary(inspection)),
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

function buildTokenSecretModal(customId, { title, notes = false }) {
  const modal = new ModalBuilder().setCustomId(customId).setTitle(title);

  const tokenInput = new TextInputBuilder()
    .setCustomId("token")
    .setLabel("Discord Bot Token")
    .setStyle(TextInputStyle.Paragraph)
    .setPlaceholder("Paste token here...")
    .setRequired(true);

  modal.addComponents(new ActionRowBuilder().addComponents(tokenInput));

  if (notes) {
    const notesInput = new TextInputBuilder()
      .setCustomId("notes")
      .setLabel("Notes (Optional)")
      .setStyle(TextInputStyle.Short)
      .setPlaceholder("e.g. Premium pool")
      .setRequired(false);

    modal.addComponents(new ActionRowBuilder().addComponents(notesInput));
  }

  return modal;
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

function formatTokenSummary(token) {
  return (
    `**Row ID:** \`${token.id}\`\n` +
    `**Client ID:** \`${token.client_id}\`\n` +
    `**Status:** \`${token.status}\`\n` +
    `**Assigned Bot:** \`${token.used_by_bot_id || "none"}\`\n` +
    `**Subscription:** \`${token.subscription_id || "none"}\`\n` +
    `**Added At:** \`${token.added_at || "unknown"}\`\n` +
    `**Last Validated:** \`${token.last_validated_at || "never"}\`\n` +
    `**Notes:** ${token.notes || "None"}`
  );
}

function formatBotSummary(inspection) {
  const subscription = inspection.subscription || inspection.runtimeConfig?.subscription;
  const profile = inspection.runtimeConfig?.profile || null;
  const token = inspection.token || null;
  return (
    `**Bot ID:** \`${inspection.botId}\`\n` +
    `**Running:** \`${inspection.running ? "yes" : "no"}\`\n` +
    `**Startup Error:** ${inspection.startupError || "None"}\n` +
    `**Subscription:** \`${subscription?.id || "unknown"}\`\n` +
    `**Owner:** <@${subscription?.owner_id || "unknown"}>\n` +
    `**Guild:** \`${subscription?.server_id || "unknown"}\`\n` +
    `**Status:** \`${subscription?.status || "unknown"}\`\n` +
    `**Token:** \`${token?.client_id || "unbound"}\`\n` +
    `**Token State:** \`${token?.status || "none"}\`\n` +
    `**Profile Name:** ${profile?.name || "None"}\n` +
    `**Permanent Channel:** \`${profile?.permChannelId || "none"}\`\n` +
    `**Temporary Channel:** \`${profile?.tempChannelId || "none"}\``
  );
}

function formatProfileSummary(inspection) {
  const subscription = inspection.subscription || null;
  const profile = inspection.profile || null;
  return (
    `**Bot ID:** \`${inspection.botId}\`\n` +
    `**Subscription:** \`${subscription?.id || "unknown"}\`\n` +
    `**Owner:** <@${subscription?.owner_id || "unknown"}>\n` +
    `**Guild:** \`${subscription?.server_id || "unknown"}\`\n` +
    `**Name:** ${profile?.name || "None"}\n` +
    `**Avatar URL:** ${profile?.avatarUrl || "None"}\n` +
    `**Banner URL:** ${profile?.bannerUrl || "None"}\n` +
    `**Status Text:** ${profile?.statusText || "None"}\n` +
    `**Activity:** ${profile?.activity || "None"}\n` +
    `**Permanent Channel:** \`${profile?.permChannelId || "none"}\`\n` +
    `**Temporary Channel:** \`${profile?.tempChannelId || "none"}\`\n` +
    `**Control Panel Image:** ${profile?.controlPanelImageUrl || "None"}`
  );
}
