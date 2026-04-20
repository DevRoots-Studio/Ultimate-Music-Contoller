import { SlashCommandBuilder, MessageFlags } from "discord.js";
import { CAPABILITIES } from "../../services/AuthorizationService.js";

export const data = new SlashCommandBuilder()
  .setName("subscription")
  .setDescription("Manage your subscriptions")
  .addSubcommand((sub) =>
    sub
      .setName("extend")
      .setDescription("Extend a subscription by a duration")
      .addStringOption((opt) =>
        opt
          .setName("target")
          .setDescription(
            "Subscription ID or bot ID associated with the subscription",
          )
          .setRequired(true),
      )
      .addStringOption((opt) =>
        opt
          .setName("duration")
          .setDescription("Duration to add (e.g. 7d, 1mo)")
          .setRequired(true),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("freeze")
      .setDescription("Freeze a subscription (pause time, stop bots)")
      .addStringOption((opt) =>
        opt
          .setName("target")
          .setDescription(
            "Subscription ID or bot ID associated with the subscription",
          )
          .setRequired(true),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("unfreeze")
      .setDescription(
        "Unfreeze a previously frozen subscription (resume time, restart bots)",
      )
      .addStringOption((opt) =>
        opt
          .setName("target")
          .setDescription(
            "Subscription ID or bot ID associated with the subscription",
          )
          .setRequired(true),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("cancel")
      .setDescription("Soft-cancel a subscription (stop bots, keep history)")
      .addStringOption((opt) =>
        opt
          .setName("target")
          .setDescription(
            "Subscription ID or bot ID associated with the subscription",
          )
          .setRequired(true),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("max_bots")
      .setDescription("Set the maximum bot capacity for a subscription")
      .addStringOption((opt) =>
        opt
          .setName("target")
          .setDescription(
            "Subscription ID or bot ID associated with the subscription",
          )
          .setRequired(true),
      )
      .addIntegerOption((opt) =>
        opt
          .setName("value")
          .setDescription("New maximum number of bots")
          .setMinValue(1)
          .setRequired(true),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("transfer_owner")
      .setDescription("Transfer a subscription to a new owner")
      .addStringOption((opt) =>
        opt
          .setName("target")
          .setDescription(
            "Subscription ID or bot ID associated with the subscription",
          )
          .setRequired(true),
      )
      .addUserOption((opt) =>
        opt
          .setName("user")
          .setDescription("New subscription owner")
          .setRequired(true),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("admin_add")
      .setDescription("Add an admin to your subscription (Owner only)")
      .addStringOption((opt) =>
        opt
          .setName("target")
          .setDescription(
            "Subscription ID or bot ID associated with the subscription",
          )
          .setRequired(true),
      )
      .addUserOption((opt) =>
        opt
          .setName("user")
          .setDescription("User to add as subscription admin")
          .setRequired(true),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("admin_remove")
      .setDescription("Remove an admin from your subscription (Owner only)")
      .addStringOption((opt) =>
        opt
          .setName("target")
          .setDescription(
            "Subscription ID or bot ID associated with the subscription",
          )
          .setRequired(true),
      )
      .addUserOption((opt) =>
        opt
          .setName("user")
          .setDescription("User to remove as subscription admin")
          .setRequired(true),
      ),
  );

export async function run({ interaction, client }) {
  const mainController = client.mainController;
  const subcommand = interaction.options.getSubcommand();
  const target = interaction.options.getString("target");

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    const sub =
      await mainController.subscriptionManager.getSubscription(target);
    if (!sub) {
      return interaction.editReply(
        "❌ Subscription not found for the given ID or bot ID.",
      );
    }

    if (subcommand === "freeze") {
      if (
        !(await mainController.authorizationService.requireSubscriptionCapability(
          interaction,
          CAPABILITIES.SUBSCRIPTION_MANAGE,
          { subscriptionId: sub.id },
        ))
      ) {
        return;
      }
      await mainController.subscriptionManager.freezeSubscription(sub.id);
      return interaction.editReply(
        "🧊 Subscription has been frozen. Bots have been stopped and time is paused.",
      );
    }

    if (subcommand === "extend") {
      if (
        !(await mainController.authorizationService.requireSubscriptionCapability(
          interaction,
          CAPABILITIES.SUBSCRIPTION_MANAGE,
          { subscriptionId: sub.id },
        ))
      ) {
        return;
      }
      const duration = interaction.options.getString("duration");
      await mainController.subscriptionManager.extendSubscription(
        sub.id,
        duration,
      );
      return interaction.editReply(
        `✅ Subscription extended by \`${duration}\`.`,
      );
    }

    if (subcommand === "unfreeze") {
      if (
        !(await mainController.authorizationService.requireSubscriptionCapability(
          interaction,
          CAPABILITIES.SUBSCRIPTION_MANAGE,
          { subscriptionId: sub.id },
        ))
      ) {
        return;
      }
      await mainController.subscriptionManager.unfreezeSubscription(sub.id);
      return interaction.editReply(
        "🔓 Subscription has been unfrozen. Time has resumed and bots are restarting.",
      );
    }

    if (subcommand === "cancel") {
      if (
        !(await mainController.authorizationService.requireSubscriptionCapability(
          interaction,
          CAPABILITIES.SUBSCRIPTION_MANAGE,
          { subscriptionId: sub.id },
        ))
      ) {
        return;
      }
      await mainController.subscriptionManager.cancelSubscription(sub.id);
      return interaction.editReply(
        "🚫 Subscription has been cancelled. Bots have been stopped, but history is preserved.",
      );
    }

    if (subcommand === "max_bots") {
      if (
        !(await mainController.authorizationService.requireSubscriptionCapability(
          interaction,
          CAPABILITIES.SUBSCRIPTION_MANAGE,
          { subscriptionId: sub.id },
        ))
      ) {
        return;
      }
      const value = interaction.options.getInteger("value");
      await mainController.subscriptionManager.updateSubscriptionMaxBots(
        sub.id,
        value,
      );
      return interaction.editReply(
        `✅ Subscription bot capacity updated to \`${value}\`.`,
      );
    }

    if (subcommand === "transfer_owner") {
      if (
        !(await mainController.authorizationService.requireSubscriptionCapability(
          interaction,
          CAPABILITIES.SUBSCRIPTION_MANAGE,
          {
            subscriptionId: sub.id,
            requireOwner: true,
            denyMessage:
              "❌ Only the subscription owner or a system owner can transfer ownership.",
          },
        ))
      ) {
        return;
      }
      const user = interaction.options.getUser("user");
      await mainController.subscriptionManager.transferSubscriptionOwnership(
        sub.id,
        user.id,
        interaction.user.id,
      );
      return interaction.editReply(
        `✅ Subscription ownership transferred to <@${user.id}>.`,
      );
    }

    if (subcommand === "admin_add") {
      if (
        !(await mainController.authorizationService.requireSubscriptionCapability(
          interaction,
          CAPABILITIES.SUBSCRIPTION_MANAGE,
          {
            subscriptionId: sub.id,
            requireOwner: true,
            denyMessage:
              "❌ Only the subscription owner can add admins.",
          },
        ))
      ) {
        return;
      }
      const user = interaction.options.getUser("user");
      await mainController.subscriptionManager.addAdmin(
        sub.id,
        user.id,
        interaction.user.id,
      );
      return interaction.editReply(
        `✅ <@${user.id}> has been added as an admin for this subscription.`,
      );
    }

    if (subcommand === "admin_remove") {
      if (
        !(await mainController.authorizationService.requireSubscriptionCapability(
          interaction,
          CAPABILITIES.SUBSCRIPTION_MANAGE,
          {
            subscriptionId: sub.id,
            requireOwner: true,
            denyMessage:
              "❌ Only the subscription owner can remove admins.",
          },
        ))
      ) {
        return;
      }
      const user = interaction.options.getUser("user");
      await mainController.subscriptionManager.removeAdmin(sub.id, user.id);
      return interaction.editReply(
        `✅ <@${user.id}> has been removed as an admin.`,
      );
    }

    return interaction.editReply("❌ Unknown subcommand.");
  } catch (error) {
    console.error(error);
    return interaction.editReply(`❌ Error: ${error.message}`);
  }
}

