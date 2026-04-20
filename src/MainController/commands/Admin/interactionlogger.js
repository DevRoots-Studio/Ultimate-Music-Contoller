import {
  SlashCommandBuilder,
  MessageFlags,
  ChannelType,
  ContainerBuilder,
  TextDisplayBuilder,
  Colors,
} from "discord.js";

function buildDefaultSettings() {
  return {
    enabled: false,
    logType: {
      button: { enabled: false, channelId: "" },
      selectMenu: { enabled: false, channelId: "" },
      modal: { enabled: false, channelId: "" },
      contextMenu: { enabled: false, channelId: "" },
      command: { enabled: false, channelId: "" },
      infraction: { enabled: false, channelId: "" },
    },
    noLogCustomIds: ["confess_button", "confess_modal"],
  };
}

function getSettings(mainController) {
  if (!mainController.sqliteService.initialized) return null;
  return (
    mainController.systemSettingsRepository.getJson(
      "interaction_logger.settings",
      null,
    ) || buildDefaultSettings()
  );
}

export const data = new SlashCommandBuilder()
  .setName("interactionlogger")
  .setDescription("Configure the Interactions Logger System (Owner Only)")
  .addStringOption((option) =>
    option
      .setName("type")
      .setDescription("The section to configure")
      .setRequired(true)
      .addChoices(
        { name: "Global System", value: "global" },
        { name: "Buttons", value: "button" },
        { name: "Select Menus", value: "selectMenu" },
        { name: "Modals", value: "modal" },
        { name: "Context Menus", value: "contextMenu" },
        { name: "Slash Commands", value: "command" },
        { name: "Voice Infractions", value: "infraction" },
      ),
  )
  .addChannelOption((option) =>
    option
      .setName("channel")
      .setDescription("Set the logging channel for this section")
      .addChannelTypes(ChannelType.GuildText)
      .setRequired(false),
  )
  .addBooleanOption((option) =>
    option
      .setName("status")
      .setDescription("Enable or Disable this section")
      .setRequired(false),
  );

export async function run({ interaction, client }) {
  const mainController = client.mainController;

  // Check permissions (System Owner)
  if (!(await mainController.isOwner(interaction.user.id))) {
    return interaction.reply({
      content: "❌ You do not have permission to use this command.",
      flags: MessageFlags.Ephemeral,
    });
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    const type = interaction.options.getString("type");
    const channel = interaction.options.getChannel("channel");
    const status = interaction.options.getBoolean("status");

    let configData = getSettings(mainController);

    // Guard case for DB issue
    if (!configData) {
      return interaction.editReply({
        content: "❌ Database not fully initialized yet.",
        flags: MessageFlags.Ephemeral,
      });
    }

    let updated = false;
    let responseText = `# 📝 Configuration Update: ${
      type.charAt(0).toUpperCase() + type.slice(1)
    }\n\n`;

    if (type === "global") {
      if (status !== null) {
        configData.enabled = status;
        responseText += `> **Status**: ${
          status ? "✅ Enabled" : "❌ Disabled"
        }\n`;
        updated = true;
      } else {
        const container = new ContainerBuilder()
          .setAccentColor(Colors.Red)
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
              "# ❌ Missing Status\n\nYou must provide a status (True/False) for Global settings.",
            ),
          );
        return interaction.editReply({
          components: [container],
          flags: MessageFlags.IsComponentsV2,
        });
      }
    } else {
      if (!configData.logType) configData.logType = {};
      if (!configData.logType[type])
        configData.logType[type] = { enabled: true, channelId: "" };

      if (status !== null) {
        configData.logType[type].enabled = status;
        responseText += `> **Status**: ${
          status ? "✅ Enabled" : "❌ Disabled"
        }\n`;
        updated = true;
      }

      if (channel) {
        if (channel.type !== ChannelType.GuildText) {
          const container = new ContainerBuilder()
            .setAccentColor(Colors.Red)
            .addTextDisplayComponents(
              new TextDisplayBuilder().setContent(
                "# ❌ Invalid Channel\n\nPlease select a valid Text Channel.",
              ),
            );
          return interaction.editReply({
            components: [container],
            flags: MessageFlags.IsComponentsV2,
          });
        }
        configData.logType[type].channelId = channel.id;
        responseText += `> **Channel**: <#${channel.id}>\n`;
        updated = true;
      }
    }

    if (updated) {
      mainController.systemSettingsRepository.setJson(
        "interaction_logger.settings",
        configData,
      );
      const container = new ContainerBuilder()
        .setAccentColor(Colors.Green)
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(responseText),
        );
      await interaction.editReply({
        components: [container],
        flags: MessageFlags.IsComponentsV2,
      });
    } else {
      const container = new ContainerBuilder()
        .setAccentColor(Colors.Yellow)
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            "# ⚠️ No Changes Detected\n\nPlease provide an option to update.",
          ),
        );
      await interaction.editReply({
        components: [container],
        flags: MessageFlags.IsComponentsV2,
      });
    }
  } catch (e) {
    console.debug("InteractionsLoggerSettings Error:", e.message);
    const container = new ContainerBuilder()
      .setAccentColor(Colors.Red)
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          "# ❌ Error\n\nAn unexpected error occurred.",
        ),
      );
    await interaction.editReply({
      components: [container],
      flags: MessageFlags.IsComponentsV2,
    });
  }
}
