import {
  SlashCommandBuilder,
  ButtonBuilder,
  ButtonStyle,
  ActionRowBuilder,
  MessageFlags,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  Colors,
} from "discord.js";

export const data = new SlashCommandBuilder()
  .setName("redeem")
  .setDescription("Redeem a license code to start or extend a subscription")
  .addStringOption((option) =>
    option
      .setName("code")
      .setDescription("The license code (DevR-...)")
      .setRequired(true),
  );

export async function run({ interaction, client }) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const code = interaction.options.getString("code");
  const mainController = client.mainController;
  const licenseManager = mainController.licenseManager;

  try {
    // 1. Validate code via SQLite
    const licenses = await licenseManager.getAllLicenses();
    const license = licenses.find((l) => l.code === code);

    if (!license) {
      return interaction.editReply(
        "❌ **Invalid license code.** Please check and try again.",
      );
    }

    // 2. Map status (handle SQLite names)
    const status = license.status.toLowerCase();
    if (status !== "active") {
      return interaction.editReply(`❌ This license is already **${status}**.`);
    }

    if (
      license.usedCount >= license.maxUses ||
      license.used_count >= license.max_uses
    ) {
      return interaction.editReply(
        "❌ This license has reached its maximum usage limit.",
      );
    }

    // 3. Check for existing subscriptions for this user
    const userSubs =
      await mainController.subscriptionManager.getUserSubscriptions(
        interaction.user.id,
      );

    // 4. Prepare UI Container
    const maxBots = license.maxBotsPerUse || license.max_bots_per_use || 1;
    const container = new ContainerBuilder()
      .setAccentColor(Colors.Green)
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent("## 🎫 License Code Valid!"),
        new TextDisplayBuilder().setContent(
          `**Duration:** \`${license.duration}\`\n` +
            `**Bot Capacity:** \`${maxBots} Bot(s)\`\n` +
            `**Uses Remaining:** \`${license.maxUses - license.usedCount}\` / \`${license.maxUses}\` \n` +
            `**Note:** ${license.note || "None"}`,
        ),
      )
      .addSeparatorComponents(new SeparatorBuilder());

    const buttons = [
      new ButtonBuilder()
        .setCustomId(`redeem_extend_${code}`)
        .setLabel("Extend Subscription")
        .setStyle(ButtonStyle.Primary)
        .setEmoji("➕"),
      new ButtonBuilder()
        .setCustomId(`redeem_create_${code}`)
        .setLabel("Create New Bot")
        .setStyle(ButtonStyle.Success)
        .setEmoji("🆕"),
    ];

    container.addActionRowComponents(
      new ActionRowBuilder().addComponents(buttons),
    );

    await interaction.editReply({
      components: [container],
      flags: MessageFlags.IsComponentsV2,
    });
  } catch (error) {
    console.error(error);
    await interaction.editReply(
      "❌ An error occurred while checking the code: " + error.message,
    );
  }
}
