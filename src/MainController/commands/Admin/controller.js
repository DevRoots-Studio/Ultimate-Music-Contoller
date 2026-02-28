import {
  SlashCommandBuilder,
  ContainerBuilder,
  TextDisplayBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  SeparatorBuilder,
} from "discord.js";
import logger from "../../../shared/utils/logger.js";
import { formatTimeRemaining } from "../../../shared/utils/helpers.js";

export const data = new SlashCommandBuilder()
  .setName("controller")
  .setDescription("Main Controller management commands")
  .addSubcommandGroup((group) =>
    group
      .setName("bots")
      .setDescription("Manage and list music bots")
      .addSubcommand((subcommand) =>
        subcommand
          .setName("list")
          .setDescription("List all registered bots and their status")
          .addIntegerOption((option) =>
            option
              .setName("page")
              .setDescription("The page to view")
              .setMinValue(1),
          ),
      ),
  )
  .addSubcommandGroup((group) =>
    group
      .setName("system")
      .setDescription("System administration and maintenance")
      .addSubcommand((subcommand) =>
        subcommand
          .setName("migrate")
          .setDescription("Migrate data from legacy JSON to new SQLite system"),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("stats")
          .setDescription("Display advanced system and process statistics"),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("ramadan")
          .setDescription(
            "Enable or disable Ramadan mode (only Islamic content on all music bots)",
          )
          .addBooleanOption((option) =>
            option
              .setName("enable")
              .setDescription(
                "True to enable, false to disable. Omit to show current status.",
              ),
          ),
      ),
  );

export async function run({ interaction, client }) {
  const mainController = client.mainController;

  // Check permissions (Owner Only)
  if (!(await mainController.isOwner(interaction.user.id))) {
    return interaction.reply({
      content: "❌ You do not have permission to use this command.",
      flags: MessageFlags.Ephemeral,
    });
  }

  const subcommand = interaction.options.getSubcommand();
  const group = interaction.options.getSubcommandGroup();

  if (group === "bots" && subcommand === "list") {
    await handleListBots(interaction, mainController);
  } else if (group === "system" && subcommand === "migrate") {
    await handleMigration(interaction, mainController);
  } else if (group === "system" && subcommand === "stats") {
    await handleSystemStats(interaction, mainController);
  } else if (group === "system" && subcommand === "ramadan") {
    await handleRamadan(interaction, mainController);
  }
}

async function handleMigration(interaction, mainController) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    const MigrationService = (
      await import("../../services/MigrationService.js")
    ).default;
    const migrationService = new MigrationService(mainController);

    await interaction.editReply(
      "⏳ Starting full data migration (JSON -> SQLite)... This may take a moment.",
    );

    const result = await migrationService.runMigration();

    await interaction.editReply(
      "✅ **Data Migration Successful!**\nAll subscriptions, bots, profiles, tokens, and license codes have been imported into the SQLite database.\n\nJSON data remains intact as backup.",
    );
  } catch (error) {
    logger.error("Data migration command failed", "ControllerCommand", error);
    await interaction.editReply(`❌ **Migration Failed:** ${error.message}`);
  }
}

async function handleSystemStats(interaction, mainController) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    const stats = await mainController.getStatistics();
    const tokenStats = await mainController.tokenManager.getStockStatus();

    const embed = new ContainerBuilder().addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `## 📊 System Statistics\n` +
          `**Uptime:** \`${Math.floor(stats.uptime / 3600)}h ${Math.floor((stats.uptime % 3600) / 60)}m\`\n` +
          `**Memory Usage:** \`${Math.round(stats.memoryUsage.rss / 1024 / 1024)}MB\` (RSS)\n\n` +
          `### 🤖 Bots & Subscriptions\n` +
          `**Total Bots:** \`${stats.subControllers.total}\`\n` +
          `**Online / Offline:** \`🟢 ${stats.subControllers.online} / 🔴 ${stats.subControllers.offline}\`\n` +
          `**Active Subs:** \`${stats.subscriptions.active}\`\n` +
          `**Expiring (7d):** \`${stats.subscriptions.expiring}\`\n\n` +
          `### 🗝️ Token Stock\n` +
          `**Total in Pool:** \`${tokenStats.total}\`\n` +
          `**Available:** \`🟢 ${tokenStats.available}\`\n` +
          `**Used:** \`🔴 ${tokenStats.used}\``,
      ),
    );

    await interaction.editReply({
      components: [embed],
      flags: MessageFlags.IsComponentsV2,
    });
  } catch (error) {
    await interaction.editReply(`❌ Failed to get stats: ${error.message}`);
  }
}

async function handleRamadan(interaction, mainController) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    const SQLiteService = (
      await import("../../../shared/database/SQLiteService.js")
    ).default;
    const enableOpt = interaction.options.getBoolean("enable");

    if (enableOpt !== null) {
      if (!SQLiteService.initialized) {
        return interaction.editReply(
          "❌ SQLite is not initialized. Ramadan mode is stored in the database.",
        );
      }
      SQLiteService.setConfig(
        "ramadan_mode_enabled",
        enableOpt ? "true" : "false",
      );
      const botManager =
        mainController.subControllerManager?.localSubController?.botManager;
      if (botManager) {
        for (const musicBot of botManager.getAllBots()) {
          if (musicBot.config.subscription) {
            musicBot.config.subscription.ramadanModeEnabled = enableOpt;
          }
        }
      }
      await interaction.editReply(
        `🕋 **Ramadan mode** is now **${enableOpt ? "enabled" : "disabled"}** for all music bots.${enableOpt ? " Only Islamic content (Quran, nasheeds, lectures) will be allowed." : ""}`,
      );
      return;
    }

    let current = false;
    if (SQLiteService.initialized) {
      current = SQLiteService.getConfig("ramadan_mode_enabled") === "true";
    }
    await interaction.editReply(
      `🕋 **Ramadan mode** is currently **${current ? "enabled" : "disabled"}**. Use \`/controller system ramadan enable: true/false\` to change.${!SQLiteService.initialized ? " (Database not in use; enable SQLite to toggle.)" : ""}`,
    );
  } catch (error) {
    logger.error("Ramadan command failed", "ControllerCommand", error);
    await interaction.editReply(`❌ Failed: ${error.message}`);
  }
}

async function handleListBots(interaction, mainController) {
  await interaction.deferReply();

  try {
    const allSubscriptions = (
      await mainController.subscriptionManager.getActiveSubscriptions()
    ).concat(
      await mainController.subscriptionManager.getExpiredSubscriptions(),
    );

    if (allSubscriptions.length === 0) {
      return interaction.editReply({
        content: "No bots are registered in the system.",
      });
    }

    // Grouping: server => subcontroller => bot
    const serverMap = new Map();

    for (const sub of allSubscriptions) {
      const serverId = sub.serverId || sub.server_id || "Global / Unknown";
      if (!serverMap.has(serverId)) {
        serverMap.set(serverId, []);
      }
      serverMap.get(serverId).push(sub);
    }

    const itemsPerPage = 5;
    const pages = [];
    const serverIds = Array.from(serverMap.keys());

    for (const serverId of serverIds) {
      const subs = serverMap.get(serverId);
      let serverName = "Unknown Server";
      try {
        const guild = await mainController.client.guilds
          .fetch(serverId)
          .catch(() => null);
        if (guild) serverName = guild.name;
      } catch (e) {
        logger.debug(
          `Failed to fetch guild ${serverId}: ${e.message}`,
          "ControllerCommand",
        );
      }

      let serverContent = `### 🏰 Server: ${serverName}\n`;
      serverContent += `╰── **🤖 SubController: Local**\n`;

      for (let j = 0; j < subs.length; j++) {
        const sub = subs[j];
        const isLastBot = j === subs.length - 1;

        // Multi-bot support logic
        const bots = sub.bots || (sub.botId ? [{ bot_id: sub.botId }] : []);

        for (let k = 0; k < bots.length; k++) {
          const bot = bots[k];
          const botId = bot.bot_id || bot.botId;
          const profile =
            await mainController.botProfileManager.getBotProfile(botId);
          const botName = profile?.name || "Unnamed Bot";

          const isRunning =
            mainController.subControllerManager.localSubController.botManager.isBotRunning(
              botId,
            );
          const botInstance =
            mainController.subControllerManager.localSubController.botManager.getBot(
              botId,
            );
          const isOnline = botInstance?.isOnline();

          let statusEmoji = "🔴";
          let statusText = "Offline";

          if (isRunning) {
            if (isOnline) {
              statusEmoji = "🟢";
              statusText = "Online";
            } else {
              statusEmoji = "🟡";
              statusText = "Starting/Connecting";
            }
          } else {
            const error =
              mainController.subControllerManager.localSubController.botManager.getBotError(
                botId,
              );
            if (error) {
              statusEmoji = "⚠️";
              statusText = `Error: ${error}`;
            }
          }

          const expiryDate = sub.end_date || sub.endDate;
          const expiry =
            new Date(expiryDate) < new Date()
              ? "Expired"
              : formatTimeRemaining(expiryDate);

          const isLastOfAll = isLastBot && k === bots.length - 1;
          const botPrefix = isLastOfAll ? "    ╰──" : "    ├──";
          const subPrefix = isLastOfAll ? "    " : "    │";

          serverContent += `${botPrefix} **${botName}** \`${botId}\`\n`;
          serverContent += `${subPrefix}       ┃ Status: ${statusEmoji} ${statusText}\n`;
          serverContent += `${subPrefix}       ╰ Expiry: ${expiry}\n`;
        }
      }

      pages.push(serverContent);
    }

    const CHUNK_SIZE = 3;
    const finalPages = [];
    for (let i = 0; i < pages.length; i += CHUNK_SIZE) {
      finalPages.push(pages.slice(i, i + CHUNK_SIZE).join("\n"));
    }

    let currentPage = (interaction.options.getInteger("page") || 1) - 1;
    if (currentPage < 0) currentPage = 0;
    if (currentPage >= finalPages.length) currentPage = finalPages.length - 1;
    if (finalPages.length === 0) currentPage = 0;

    const generatePayload = (pageIndex) => {
      if (finalPages.length === 0) return { content: "No servers found." };

      const infoContainer = new ContainerBuilder().addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `## 🤖 System Controller - Registered Bots\n` +
            finalPages[pageIndex] +
            `\n\n**Page ${pageIndex + 1} of ${finalPages.length} | Total Servers: ${pages.length}**`,
        ),
      );

      if (finalPages.length > 1) {
        infoContainer.addSeparatorComponents(new SeparatorBuilder());
        infoContainer.addActionRowComponents(
          new ActionRowBuilder().addComponents(
            new ButtonBuilder()
              .setCustomId(`controller_bots_list_prev_${pageIndex}`)
              .setEmoji("⬅️")
              .setLabel("Previous")
              .setStyle(ButtonStyle.Secondary)
              .setDisabled(pageIndex === 0),
            new ButtonBuilder()
              .setCustomId(`controller_bots_list_next_${pageIndex}`)
              .setEmoji("➡️")
              .setLabel("Next")
              .setStyle(ButtonStyle.Secondary)
              .setDisabled(pageIndex === finalPages.length - 1),
          ),
        );
      }

      return {
        components: [infoContainer],
        flags: MessageFlags.IsComponentsV2,
      };
    };

    const response = await interaction.editReply(generatePayload(currentPage));

    if (finalPages.length > 1) {
      const collector = response.createMessageComponentCollector({
        time: 300000,
      });

      collector.on("collect", async (i) => {
        if (i.user.id !== interaction.user.id) {
          return i.reply({
            content: "You cannot use these buttons.",
            flags: MessageFlags.Ephemeral,
          });
        }

        const parts = i.customId.split("_");
        const action = parts[3];
        const index = parts[4];
        let newIndex = parseInt(index);

        if (action === "prev") newIndex--;
        if (action === "next") newIndex++;

        await i.update(generatePayload(newIndex));
      });
    }
  } catch (error) {
    logger.error("Error in controller bots list", "ControllerCommand", error);
    await interaction.editReply({
      content: `❌ An error occurred: ${error.message}`,
    });
  }
}

export const options = {
  // CommandKit options
  deleted: false,
};
