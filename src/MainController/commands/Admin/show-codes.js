import {
  SlashCommandBuilder,
  MessageFlags,
  ContainerBuilder,
  TextDisplayBuilder,
  Colors,
} from "discord.js";
import { CAPABILITIES } from "../../services/AuthorizationService.js";

export const data = new SlashCommandBuilder()
  .setName("show-codes")
  .setDescription("List license codes (Owner Only)")
  .addStringOption((opt) =>
    opt
      .setName("status")
      .setDescription("Filter by status")
      .addChoices(
        { name: "All", value: "all" },
        { name: "Active", value: "active" },
        { name: "Used", value: "used" },
        { name: "Disabled", value: "disabled" },
      )
      .setRequired(false),
  )
  .addStringOption((opt) =>
    opt
      .setName("creator")
      .setDescription("Filter by creator user ID")
      .setRequired(false),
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

  const statusFilter = interaction.options.getString("status") || "all";
  const creatorId = interaction.options.getString("creator") || null;

  try {
    let licenses = await mainController.licenseManager.getAllLicenses();

    if (statusFilter !== "all") {
      licenses = licenses.filter(
        (l) => (l.status || "").toLowerCase() === statusFilter.toLowerCase(),
      );
    }
    if (creatorId) {
      licenses = licenses.filter(
        (l) => (l.createdBy || l.created_by) === creatorId,
      );
    }

    if (licenses.length === 0) {
      return interaction.editReply(
        `No license codes found with the given filters.`,
      );
    }

    const lines = licenses.slice(0, 20).map((l) => {
      const used = l.usedCount ?? l.used_count ?? 0;
      const max = l.maxUses ?? l.max_uses ?? 1;
      return (
        `• \`${l.code}\` **${(l.status || "").toLowerCase()}** ` +
        `(${used}/${max}) ${l.duration} — by <@${l.createdBy || l.created_by}>`
      );
    });
    const more =
      licenses.length > 20 ? `\n\n*...and ${licenses.length - 20} more*` : "";

    const container = new ContainerBuilder()
      .setAccentColor(Colors.Blurple)
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent("## License Codes"),
        new TextDisplayBuilder().setContent(lines.join("\n") + more),
      );

    return interaction.editReply({
      components: [container],
      flags: MessageFlags.IsComponentsV2,
    });
  } catch (error) {
    console.error(error);
    return interaction.editReply(
      "❌ Failed to list codes: " + error.message,
    );
  }
}
