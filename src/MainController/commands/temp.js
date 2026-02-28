import {
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ActionRowBuilder,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  MessageFlags,
} from "discord.js";

const MODAL_CUSTOM_ID = "bulkban_modal";
const INPUT_CUSTOM_ID = "bulkban_ids";

/** Match Discord snowflake (17–19 digits) */
function parseUserIds(text) {
  const raw = text
    .split(/\n/)
    .flatMap((line) => line.trim().split(/\s+/))
    .map((s) => s.trim())
    .filter(Boolean);
  return [...new Set(raw.filter((id) => /^\d{17,19}$/.test(id)))];
}

export default {
  data: {
    name: "bulkban",
    description:
      "Ban multiple users by ID (one per line). Opens a modal to enter IDs.",
  },

  run: async ({ interaction }) => {
    const modal = new ModalBuilder()
      .setCustomId(MODAL_CUSTOM_ID)
      .setTitle("Bulk Ban — User IDs");

    const idsInput = new TextInputBuilder()
      .setCustomId(INPUT_CUSTOM_ID)
      .setLabel("User IDs (one per line)")
      .setStyle(TextInputStyle.Paragraph)
      .setPlaceholder("123456789012345678\n987654321098765432")
      .setMinLength(1)
      .setMaxLength(4000)
      .setRequired(true);

    modal.addComponents(new ActionRowBuilder().addComponents(idsInput));
    await interaction.showModal(modal);

    const submitted = await interaction
      .awaitModalSubmit({
        time: 60_000,
        filter: (i) => i.user.id === interaction.user.id,
      })
      .catch(() => null);

    if (!submitted) {
      return;
    }

    const idsText = submitted.fields.getTextInputValue(INPUT_CUSTOM_ID);
    const userIds = parseUserIds(idsText);

    if (!userIds.length) {
      const container = new ContainerBuilder()
        .setAccentColor(0xffa500)
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            "⚠️ **No valid user IDs found.** Use one ID per line (17–19 digit Discord IDs).",
          ),
        );
      return submitted.reply({
        components: [container],
        flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
      });
    }

    await submitted.deferReply({ flags: MessageFlags.Ephemeral });

    const guild = submitted.guild;
    const reason = `Bulk ban by ${submitted.user.tag}`;
    const banned = [];
    const failed = [];

    for (const userId of userIds) {
      try {
        await guild.members.ban(userId, { reason });
        banned.push(userId);
      } catch (err) {
        failed.push({ id: userId, message: err.message || "Unknown error" });
      }
    }

    const lines = [
      `✅ **Banned:** ${banned.length}`,
      banned.length ? `-# ${banned.map((id) => `<@${id}>`).join(", ")}` : null,
      failed.length ? `❌ **Failed:** ${failed.length}` : null,
      ...failed.map((f) => `-# <@${f.id}> — ${f.message}`),
    ].filter(Boolean);

    const container = new ContainerBuilder()
      .setAccentColor(failed.length === 0 ? 0x00ff88 : 0xffa500)
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(lines.join("\n")),
      )
      .addSeparatorComponents(new SeparatorBuilder().setSpacing(1));

    await submitted.editReply({
      components: [container],
      flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
    });
  },

  options: {
    userPermissions: ["BanMembers"],
    botPermissions: ["BanMembers"],
  },
};
