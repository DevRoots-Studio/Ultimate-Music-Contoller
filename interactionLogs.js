import { Config } from "../../Database/index.js";
import {
  ChannelType,
  ContainerBuilder,
  Colors,
  TextDisplayBuilder,
  MessageFlags,
} from "discord.js";

/**
 * Interaction Logger – logs button, select menu, modal, context menu, and slash command
 * interactions to configurable channels. Configure via Config key "interactionsLogger".
 * Blacklisted custom IDs (e.g. confess_button, confess_modal) are never logged.
 *
 * @param {import('discord.js').Interaction} interaction
 */
export default async (interaction) => {
  const client = interaction.client;
  let Settings = await Config.get("interactionsLogger");
  let updated = false;

  if (!Settings) {
    Settings = { enabled: false, logType: {} };
    updated = true;
  }

  if (!Settings.logType) {
    Settings.logType = {};
    updated = true;
  }

  const defaultTypes = [
    "button",
    "selectMenu",
    "modal",
    "contextMenu",
    "command",
  ];
  for (const type of defaultTypes) {
    if (!Settings.logType[type]) {
      Settings.logType[type] = { enabled: false, channelId: "" };
      updated = true;
    }
  }

  if (!Array.isArray(Settings.noLogCustomIds)) {
    Settings.noLogCustomIds = [];
    updated = true;
  }

  if (updated) {
    await Config.set("interactionsLogger", Settings);
  }

  if (!Settings.enabled) return;

  /** Custom IDs that must never be logged (e.g. anonymous confessions). */
  const DEFAULT_NO_LOG_CUSTOM_IDS = ["confess_button", "confess_modal"];
  const noLogIds = [
    ...DEFAULT_NO_LOG_CUSTOM_IDS,
    ...(Settings.noLogCustomIds || []),
  ];
  const customId = interaction.customId;
  if (customId && noLogIds.includes(customId)) return;

  const getLogChannel = (featureType) => {
    const featureSettings = Settings.logType?.[featureType];

    if (!featureSettings || !featureSettings.enabled) return null;

    const targetChannelId = featureSettings.channelId || Settings.logChannel;

    if (!targetChannelId) {
      console.warn(
        `[Devroot Interactions Logger] ⚠️ ${
          featureType.charAt(0).toUpperCase() + featureType.slice(1)
        } logging is enabled but 'channelId' is missing.`,
      );
      return null;
    }

    const channel = client.channels.cache.get(targetChannelId);
    if (!channel) {
      console.warn(
        `[Devroot Interactions Logger] ⚠️ ${
          featureType.charAt(0).toUpperCase() + featureType.slice(1)
        } logging is enabled but channel with ID '${targetChannelId}' was not found.`,
      );
    }
    return channel && channel.type === ChannelType.GuildText ? channel : null;
  };

  const container = new ContainerBuilder().setAccentColor(Colors.Blurple);
  let logChannel = null;

  if (interaction.isButton()) {
    logChannel = getLogChannel("button");
    if (logChannel) {
      const content =
        `> - User: <@${interaction.user.id}>\n` +
        `> - Channel: ${
          interaction.channel?.type === ChannelType.DM
            ? "DM"
            : `<#${interaction.channelId}> (${interaction.channel?.name})`
        }\n` +
        `> - Button ID: ${interaction.customId}`;

      container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent("# **🔘 Button Interaction**"),
        new TextDisplayBuilder().setContent(content),
      );
    }
  } else if (interaction.isChatInputCommand()) {
    logChannel = getLogChannel("command");
    if (logChannel) {
      const parseOptions = (options) => {
        return (
          options
            .map((opt) => {
              if (opt.type === 1) {
                if (opt.options && opt.options.length) {
                  const subOpts = opt.options
                    .map((sub) => `>   - ${sub.name}: ${sub.value ?? "None"}`)
                    .join("\n");
                  return `> - Subcommand: ${opt.name}\n${subOpts}`;
                } else {
                  return `> - Subcommand: ${opt.name} (No options)`;
                }
              } else if (opt.type === 2) {
                if (opt.options && opt.options.length) {
                  const groupSubs = opt.options
                    .map((sub) => {
                      if (sub.options && sub.options.length) {
                        const subOpts = sub.options
                          .map((s) => `>     - ${s.name}: ${s.value ?? "None"}`)
                          .join("\n");
                        return `> - Subcommand Group: ${opt.name}\n>   - Subcommand: ${sub.name}\n${subOpts}`;
                      } else {
                        return `> - Subcommand Group: ${opt.name}\n>   - Subcommand: ${sub.name} (No options)`;
                      }
                    })
                    .join("\n");
                  return groupSubs;
                } else {
                  return `> - Subcommand Group: ${opt.name} (No subcommands)`;
                }
              } else {
                return `> - ${opt.name}: ${opt.value ?? "None"}`;
              }
            })
            .join("\n") || "> - No options provided"
        );
      };

      const optionsDescription = parseOptions(interaction.options.data);

      const content =
        `> - User: <@${interaction.user.id}>\n` +
        `> - Channel: ${
          interaction.channel?.type === ChannelType.DM
            ? "DM"
            : `<#${interaction.channelId}> (${interaction.channel?.name})`
        }\n` +
        `> - Command: /${interaction.commandName}\n` +
        optionsDescription;

      container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          "# **💬 Slash Command Interaction**",
        ),
        new TextDisplayBuilder().setContent(content),
      );
    }
  } else if (interaction.isContextMenuCommand()) {
    logChannel = getLogChannel("contextMenu");
    if (logChannel) {
      const content =
        `> - User: <@${interaction.user.id}>\n` +
        `> - Channel: ${
          interaction.channel?.type === ChannelType.DM
            ? "DM"
            : `<#${interaction.channelId}> (${interaction.channel?.name})`
        }\n` +
        `> - Command: ${interaction.commandName} (Context Menu)\n` +
        `> - Target ID: ${interaction.targetId}`;

      container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          "# **🖱️ Context Menu Interaction**",
        ),
        new TextDisplayBuilder().setContent(content),
      );
    }
  } else if (interaction.isAnySelectMenu()) {
    logChannel = getLogChannel("selectMenu");
    if (logChannel) {
      const values =
        interaction.values.map((v) => `> - ${v}`).join("\n") ||
        "> - No selection";

      const content =
        `> - User: <@${interaction.user.id}>\n` +
        `> - Channel: ${
          interaction.channel?.type === ChannelType.DM
            ? "DM"
            : `<#${interaction.channelId}> (${interaction.channel?.name})`
        }\n` +
        `> - Select Menu ID: ${interaction.customId}\n` +
        values;

      container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent("# **📑 Select Menu Interaction**"),
        new TextDisplayBuilder().setContent(content),
      );
    }
  } else if (interaction.isModalSubmit()) {
    logChannel = getLogChannel("modal");
    if (logChannel) {
      const fields =
        Array.from(interaction.fields.fields.entries())
          .map(([key, field]) => `> - ${key}: ${field.value}`)
          .join("\n") || "> - No input";

      const content =
        `> - User: <@${interaction.user.id}>\n` +
        `> - Channel: ${
          interaction.channel?.type === ChannelType.DM
            ? "DM"
            : `<#${interaction.channelId}> (${interaction.channel?.name})`
        }\n` +
        `> - Modal ID: ${interaction.customId}\n` +
        fields;

      container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent("# **📝 Modal Submission**"),
        new TextDisplayBuilder().setContent(content),
      );
    }
  }

  if (logChannel) {
    try {
      await logChannel.send({
        components: [container],
        allowedMentions: {
          parse: [],
        },
        flags: MessageFlags.IsComponentsV2,
      });
    } catch (e) {
      if (client?.logger)
        client.logger.error("Devroot InteractionLog Error", e);
      else console.error("Devroot InteractionLog Error:", e);
    }
  }
};
