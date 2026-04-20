import { SlashCommandBuilder, MessageFlags } from "discord.js";
import { CAPABILITIES } from "../../services/AuthorizationService.js";

export const data = new SlashCommandBuilder()
  .setName("disable-code")
  .setDescription("Disable a license code so it can no longer be redeemed (Owner Only)")
  .addStringOption((opt) =>
    opt
      .setName("code")
      .setDescription("The license code to disable (e.g. DevR-...)")
      .setRequired(true),
  );

export async function run({ interaction, client }) {
  const mainController = client.mainController;

  if (
    !(await mainController.authorizationService.requireSystemCapability(
      interaction,
      CAPABILITIES.SYSTEM_LICENSE_MANAGE,
    ))
  ) {
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const code = interaction.options.getString("code").trim();

  try {
    await mainController.licenseManager.disableLicense(code);
    return interaction.editReply(`✅ License code \`${code}\` has been disabled.`);
  } catch (error) {
    console.error(error);
    return interaction.editReply(
      "❌ Failed to disable code: " + error.message,
    );
  }
}
