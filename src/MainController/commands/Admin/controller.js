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
  }
}

async function handleListBots(interaction, mainController) {
  await interaction.deferReply();

  try {
    const subscriptions =
      await mainController.subscriptionManager.getActiveSubscriptions();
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
      const serverId = sub.serverId || "Global / Unknown";
      if (!serverMap.has(serverId)) {
        serverMap.set(serverId, []);
      }
      serverMap.get(serverId).push(sub);
    }

    const itemsPerPage = 5;
    const pages = [];
    const serverIds = Array.from(serverMap.keys());

    let currentEmbed = null;
    let currentBotCount = 0;

    for (const serverId of serverIds) {
      const subs = serverMap.get(serverId);
      let serverName = "Unknown Server";
      try {
        const guild = await mainController.client.guilds
          .fetch(serverId)
          .catch(() => null);
        if (guild) serverName = guild.name;
      } catch (e) {}

      let serverContent = `### 🏰 Server: ${serverName}\n`;
      serverContent += `╰── **🤖 SubController: Local**\n`;

      for (let j = 0; j < subs.length; j++) {
        const sub = subs[j];
        const isLastBot = j === subs.length - 1;
        const botId = sub.botId;
        const profile =
          await mainController.botProfileManager.getBotProfile(botId);
        const botName = profile?.name || "Unnamed Bot";

        // Check status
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

        const expiry =
          new Date(sub.endDate) < new Date()
            ? "Expired"
            : formatTimeRemaining(sub.endDate);

        const botPrefix = isLastBot ? "    ╰──" : "    ├──";
        const subPrefix = isLastBot ? "    " : "    │";

        serverContent += `${botPrefix} **${botName}** \`${botId}\`\n`;
        serverContent += `${subPrefix}       ┃ Status: ${statusEmoji} ${statusText}\n`;
        serverContent += `${subPrefix}       ╰ Expiry: ${expiry}\n`;
      }

      pages.push(serverContent);
    }

    // Since pages can be large, we might need to actually paginate the list of servers.
    // For now, let's just group them into chunks of 3 servers per page.
    const CHUNK_SIZE = 3;
    const finalPages = [];
    for (let i = 0; i < pages.length; i += CHUNK_SIZE) {
      finalPages.push(pages.slice(i, i + CHUNK_SIZE).join("\n"));
    }

    let currentPage = (interaction.options.getInteger("page") || 1) - 1;
    if (currentPage < 0) currentPage = 0;
    if (currentPage >= finalPages.length) currentPage = finalPages.length - 1;

    const generatePayload = (pageIndex) => {
      const infoContainer = new ContainerBuilder().addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `## 🤖 System Controller - Registered Bots\n` +
            finalPages[pageIndex] +
            `\n\n**Page ${pageIndex + 1} of ${finalPages.length} | Total Bots: ${allSubscriptions.length}**`,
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

        const [, , , action, index] = i.customId.split("_");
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
