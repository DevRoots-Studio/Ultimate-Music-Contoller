import {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
} from "discord.js";

export const data = new SlashCommandBuilder()
  .setName("dashboard")
  .setDescription("Manage your music bots");

export async function run({ interaction, client }) {
  await interaction.deferReply({ ephemeral: true });

  const mainController = client.mainController;
  const userId = interaction.user.id;

  try {
    const subscriptions =
      await mainController.subscriptionManager.getUserSubscriptions(userId);

    if (subscriptions.length === 0) {
      return interaction.editReply({
        content: "You do not have any music bots. Use `/redeem` to create one!",
      });
    }

    const embed = new EmbedBuilder()
      .setTitle("🤖 Music Bot Dashboard")
      .setColor("Blue")
      .setDescription(
        `You have **${subscriptions.length}** active bots. Select one below to manage.`
      );

    const options = [];
    for (const sub of subscriptions) {
      // Get profile for name
      const profile = await mainController.botProfileManager.getBotProfile(
        sub.botId
      );
      const name = profile.name || `Bot ${sub.botId.slice(-4)}`;

      options.push({
        label: name,
        description: `ID: ${sub.botId} | Expires: ${new Date(
          sub.endDate
        ).toLocaleDateString()}`,
        value: sub.botId,
        emoji: "🎵",
      });
    }

    const select = new StringSelectMenuBuilder()
      .setCustomId("dashboard_select_bot")
      .setPlaceholder("Select a bot to manage")
      .addOptions(options);

    const row = new ActionRowBuilder().addComponents(select);

    await interaction.editReply({
      embeds: [embed],
      components: [row],
    });
  } catch (error) {
    console.error(error);
    await interaction.editReply(
      "❌ An error occurred interacting with the dashboard."
    );
  }
}
