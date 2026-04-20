import { SlashCommandBuilder, MessageFlags } from "discord.js";
import { CAPABILITIES } from "../../services/AuthorizationService.js";

export const data = new SlashCommandBuilder()
  .setName("generate")
  .setDescription("Generate a new license key (Owner Only)")
  .addStringOption((option) =>
    option
      .setName("duration")
      .setDescription("Duration (e.g. 1mo, 1y, 7d)")
      .setRequired(true),
  )
  .addIntegerOption((option) =>
    option
      .setName("uses")
      .setDescription("Max uses (Default: 1)")
      .setRequired(false),
  )
  .addIntegerOption((option) =>
    option
      .setName("max_bots")
      .setDescription("Maximum bots allowed per redemption (Default: 1)")
      .setMinValue(1)
      .setRequired(false),
  )
  .addStringOption((option) =>
    option.setName("note").setDescription("Optional note").setRequired(false),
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

  const duration = interaction.options.getString("duration");
  const maxUses = interaction.options.getInteger("uses") || 1;
  const maxBotsPerUse = interaction.options.getInteger("max_bots") || 1;
  const note = interaction.options.getString("note") || "";

  try {
    const license = await mainController.licenseManager.createLicense(
      duration,
      maxUses,
      note,
      interaction.user.id,
      maxBotsPerUse,
    );

    await interaction.editReply({
      content: `✅ **License Generated!**\nCode: \`${
        license.code
      }\`\nDuration: \`${license.duration}\`\nUses: ${license.maxUses}\nBots/Use: ${
        license.maxBotsPerUse || 1
      }\nNote: ${license.note || "None"}`,
    });
  } catch (error) {
    console.error(error);
    await interaction.editReply(
      "❌ Failed to generate license: " + error.message,
    );
  }
}
