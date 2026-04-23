import {
  ChannelType,
  ContainerBuilder,
  Colors,
  TextDisplayBuilder,
  MessageFlags,
} from "discord.js";
import logger from "./logger.js";
import SQLiteService from "../database/SQLiteService.js";
import SystemSettingsRepository from "../database/repositories/SystemSettingsRepository.js";

const systemSettingsRepository = new SystemSettingsRepository();

function buildDefaultSettings() {
  return {
    enabled: true,
    logType: {
      button: { enabled: true, channelId: "" },
      selectMenu: { enabled: true, channelId: "" },
      modal: { enabled: true, channelId: "" },
      contextMenu: { enabled: true, channelId: "" },
      command: { enabled: true, channelId: "" },
      infraction: { enabled: true, channelId: "" },
    },
    noLogCustomIds: ["confess_button", "confess_modal"],
  };
}

/**
 * Ensures the interaction logger configuration exists in system_settings.
 */
function getSettings() {
  if (!SQLiteService.initialized) return null;
  const stored = systemSettingsRepository.getJson(
    "interaction_logger.settings",
    null,
  );
  if (!stored) {
    const defaultSettings = buildDefaultSettings();
    systemSettingsRepository.setJson(
      "interaction_logger.settings",
      defaultSettings,
    );
    return defaultSettings;
  }
  return stored;
}

/**
 * Safely fetches the log channel for a feature type.
 */
function getLogChannel(client, Settings, featureType) {
  const featureSettings = Settings.logType?.[featureType];

  if (!featureSettings || !featureSettings.enabled) return null;

  const targetChannelId = featureSettings.channelId || Settings.logChannel;

  if (!targetChannelId) return null; // Can't log if no channel is set!

  const channel = client.channels.cache.get(targetChannelId);
  return channel && channel.type === ChannelType.GuildText ? channel : null;
}

/**
 * Handles normal interaction logging (buttons, commands, etc)
 */
export const logInteraction = async (interaction) => {
  try {
    const client = interaction.client;
    const Settings = getSettings();
    if (!Settings || !Settings.enabled) return;

    const noLogIds = Settings.noLogCustomIds || [];
    const customId = interaction.customId;
    if (customId && noLogIds.includes(customId)) return;

    const container = new ContainerBuilder().setAccentColor(Colors.Aqua);
    let logChannel = null;

    if (interaction.isButton()) {
      logChannel = getLogChannel(client, Settings, "button");
      if (logChannel) {
        const content =
          `> - User: <@${interaction.user.id}>\n` +
          `> - Channel: ${
            interaction.channel?.type === ChannelType.DM
              ? "DM"
              : `<#${interaction.channelId}> (${interaction.channel?.name})`
          }\n` +
          `> - Button ID: \`${interaction.customId}\``;

        container.addTextDisplayComponents(
          new TextDisplayBuilder().setContent("# **🔘 Button Interaction**"),
          new TextDisplayBuilder().setContent(content),
        );
      }
    } else if (interaction.isChatInputCommand()) {
      logChannel = getLogChannel(client, Settings, "command");
      if (logChannel) {
        // Simplified command logging
        const content =
          `> - User: <@${interaction.user.id}>\n` +
          `> - Channel: ${
            interaction.channel?.type === ChannelType.DM
              ? "DM"
              : `<#${interaction.channelId}> (${interaction.channel?.name})`
          }\n` +
          `> - Command: **/${interaction.commandName}**`;

        container.addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            "# **💬 Slash Command Interaction**",
          ),
          new TextDisplayBuilder().setContent(content),
        );
      }
    } // You can add others (selectMenu, modal) as needed.

    if (logChannel) {
      await logChannel
        .send({
          components: [container],
          allowedMentions: { parse: [] },
          flags: MessageFlags.IsComponentsV2,
        })
        .catch(() => {});
    }
  } catch (e) {
    logger.error("Devroot InteractionLog Error", "InteractionLogger", e);
  }
};

/**
 * Logs an infraction (unauthorized access like wrong VC) to the log channel.
 */
export const logInfraction = async (client, details) => {
  try {
    const Settings = getSettings();
    if (!Settings || !Settings.enabled) return;

    const logChannel = getLogChannel(client, Settings, "infraction");
    if (!logChannel) return;

    const container = new ContainerBuilder().setAccentColor(Colors.Red);
    const content =
      `> - **User:** <@${details.userId}>\n` +
      `> - **Server:** ${details.guildName || "Unknown"} (${details.guildId})\n` +
      `> - **Action:** \`${details.action}\`\n` +
      `> - **Reason:** ${details.reason}\n` +
      `> - **Bot ID:** \`${details.botId}\``;

    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent("# **⚠️ Access Infraction Logged**"),
      new TextDisplayBuilder().setContent(content),
    );

    await logChannel
      .send({
        components: [container],
        allowedMentions: { parse: [] },
        flags: MessageFlags.IsComponentsV2,
      })
      .catch(() => {});
  } catch (e) {
    logger.error("Devroot InfractionLog Error", "InteractionLogger", e);
  }
};
