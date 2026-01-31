import {
  SlashCommandBuilder,
  ButtonBuilder,
  ButtonStyle,
  ActionRowBuilder,
  MessageFlags,
} from "discord.js";

export const data = new SlashCommandBuilder()
  .setName("redeem")
  .setDescription("Redeem a license code to start or extend a bot subscription")
  .addStringOption((option) =>
    option
      .setName("code")
      .setDescription("The license code (VAS-...)")
      .setRequired(true),
  );

export async function run({ interaction, client }) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const code = interaction.options.getString("code");
  const licenseManager = client.mainController.licenseManager;

  try {
    // Validate code first (without using it yet)
    // We need a method to check validity without redeeming?
    // Currently validateAndUseLicense does both.
    // Let's create a temporary "check" or just try to use it?
    // If we use it, we must commit to a bot.
    // So we can't use it yet.

    // We need to implement checkLicense in LicenseManager or just do a quick lookup here?
    // Better to add checkLicense to LicenseManager. Use directly for now to save time/complexity.

    const licenses = await licenseManager.getAllLicenses();
    const license = licenses.find((l) => l.code === code);

    if (!license) {
      return interaction.editReply("❌ Invalid license code.");
    }

    if (license.status !== "active") {
      return interaction.editReply(`❌ License is ${license.status}.`);
    }

    if (license.usedCount >= license.maxUses) {
      return interaction.editReply("❌ License has reached maximum uses.");
    }

    // Code is technically valid.
    // Ask user what to do.

    const createBtn = new ButtonBuilder()
      .setCustomId(`redeem_create_${code}`)
      .setLabel("Create New Bot")
      .setStyle(ButtonStyle.Success)
      .setEmoji("🆕");

    const extendBtn = new ButtonBuilder()
      .setCustomId(`redeem_extend_${code}`)
      .setLabel("Extend Existing Bot")
      .setStyle(ButtonStyle.Primary)
      .setEmoji("➕");

    const row = new ActionRowBuilder().addComponents(createBtn, extendBtn);

    await interaction.editReply({
      content: `✅ **Code Valid!**\nDuration: \`${license.duration}\`\nNote: ${
        license.note || "None"
      }\n\nWhat would you like to do?`,
      components: [row],
    });
  } catch (error) {
    console.error(error);
    await interaction.editReply(
      "❌ An error occurred while checking the code.",
    );
  }
}
