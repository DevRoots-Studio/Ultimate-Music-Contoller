import {
  SlashCommandBuilder,
  ButtonBuilder,
  ButtonStyle,
  ActionRowBuilder,
  MessageFlags,
  EmbedBuilder,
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

    // 4. Prepare Embed
    const maxBots = license.maxBotsPerUse || license.max_bots_per_use || 1;
    const embed = new EmbedBuilder()
      .setTitle("🎫 License Code Valid!")
      .setColor("#2ecc71")
      .addFields(
        { name: "Duration", value: `\`${license.duration}\``, inline: true },
        { name: "Bot Limit", value: `\`${maxBots} Bot(s)\``, inline: true },
        { name: "Note", value: license.note || "None" },
      )
      .setFooter({ text: "Select an option below to proceed" });

    const buttons = [];

    // If no existing subs, only allow creating new
    if (userSubs.length === 0) {
      buttons.push(
        new ButtonBuilder()
          .setCustomId(`redeem_create_${code}`)
          .setLabel("Create New Subscription")
          .setStyle(ButtonStyle.Success)
          .setEmoji("🆕"),
      );
    } else {
      // User has existing subs
      buttons.push(
        new ButtonBuilder()
          .setCustomId(`redeem_extend_${code}`)
          .setLabel("Extend Existing Subscription")
          .setStyle(ButtonStyle.Primary)
          .setEmoji("➕"),
      );

      // Also allow new one if they want separate containers
      buttons.push(
        new ButtonBuilder()
          .setCustomId(`redeem_create_${code}`)
          .setLabel("Create Separate Subscription")
          .setStyle(ButtonStyle.Secondary)
          .setEmoji("📂"),
      );
    }

    const row = new ActionRowBuilder().addComponents(buttons);

    await interaction.editReply({
      embeds: [embed],
      components: [row],
    });
  } catch (error) {
    console.error(error);
    await interaction.editReply(
      "❌ An error occurred while checking the code: " + error.message,
    );
  }
}
