import {
  SlashCommandBuilder,
  MessageFlags,
  ContainerBuilder,
  TextDisplayBuilder,
  Colors,
} from "discord.js";
import LicenseRepository from "../../../shared/database/repositories/LicenseRepository.js";

export const data = new SlashCommandBuilder()
  .setName("redeem-history")
  .setDescription("Show your recent license code redemptions");

export async function run({ interaction, client }) {
  const mainController = client.mainController;
  const licenseRepository = new LicenseRepository();

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const userId = interaction.user.id;

  try {
    if (!mainController.sqliteService?.initialized) {
      return interaction.editReply(
        "❌ Redemption history is not available at this time.",
      );
    }

    const rows = licenseRepository.listUsageHistoryByUser(userId, 15);

    if (rows.length === 0) {
      return interaction.editReply(
        "You have no redemption history yet. Use `/redeem` to apply a license code.",
      );
    }

    const lines = rows.map((r) => {
      const ext = r.duration ? ` · **${r.duration}**` : "";
      return (
        `• \`${r.code}\` → Sub \`${r.subscription_id}\` · ${r.redeemed_at}${ext}`
      );
    });

    const container = new ContainerBuilder()
      .setAccentColor(Colors.Green)
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent("## Your redemption history"),
        new TextDisplayBuilder().setContent(lines.join("\n")),
      );

    return interaction.editReply({
      components: [container],
      flags: MessageFlags.IsComponentsV2,
    });
  } catch (error) {
    console.error(error);
    return interaction.editReply(
      "❌ Failed to load redemption history: " + error.message,
    );
  }
}
