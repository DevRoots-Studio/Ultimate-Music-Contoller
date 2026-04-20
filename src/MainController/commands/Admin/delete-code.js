import { SlashCommandBuilder, MessageFlags } from "discord.js";
import { CAPABILITIES } from "../../services/AuthorizationService.js";

export const data = new SlashCommandBuilder()
  .setName("delete-code")
  .setDescription("Permanently delete a license code from the system (Owner Only)")
  .addStringOption((opt) =>
    opt
      .setName("code")
      .setDescription("The license code to delete (e.g. DevR-...)")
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
    await mainController.licenseManager.deleteLicense(code);
    return interaction.editReply(`✅ License code \`${code}\` has been deleted.`);
  } catch (error) {
    console.error(error);
    return interaction.editReply(
      "❌ Failed to delete code: " + error.message,
    );
  }
}
