import { SlashCommandBuilder, MessageFlags } from "discord.js";

export const data = new SlashCommandBuilder()
  .setName("subscription")
  .setDescription("Manage your subscriptions (freeze, unfreeze, cancel)")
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

    const ownerId = sub.owner_id || sub.ownerId;
    const isSystemOwner = await mainController.isOwner(interaction.user.id);
    if (!isSystemOwner && ownerId !== interaction.user.id) {
      return interaction.editReply(
        "❌ You do not have permission to manage this subscription.",
      );
    }

    if (subcommand === "freeze") {
      await mainController.subscriptionManager.freezeSubscription(sub.id);
      return interaction.editReply(
        "🧊 Subscription has been frozen. Bots have been stopped and time is paused.",
      );
    }

    if (subcommand === "unfreeze") {
      await mainController.subscriptionManager.unfreezeSubscription(sub.id);
      return interaction.editReply(
        "🔓 Subscription has been unfrozen. Time has resumed and bots are restarting.",
      );
    }

    if (subcommand === "cancel") {
      await mainController.subscriptionManager.cancelSubscription(sub.id);
      return interaction.editReply(
        "🚫 Subscription has been cancelled. Bots have been stopped, but history is preserved.",
      );
    }

    return interaction.editReply("❌ Unknown subcommand.");
  } catch (error) {
    console.error(error);
    return interaction.editReply(`❌ Error: ${error.message}`);
  }
}

