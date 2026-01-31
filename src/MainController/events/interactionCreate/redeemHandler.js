import {
  ActionRowBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  StringSelectMenuBuilder,
  MessageFlags,
} from "discord.js";
import DatabaseService from "../../../shared/database/DatabaseService.js";

export default async function (interaction, client) {
  if (
    !interaction.isButton() &&
    !interaction.isModalSubmit() &&
    !interaction.isStringSelectMenu()
  )
    return;

  const { customId } = interaction;
  const mainController = client.mainController;

  // === BUTTONS ===
  if (interaction.isButton()) {
    if (customId.startsWith("redeem_create_")) {
      const code = customId.replace("redeem_create_", "");

      // Show Modal
      const modal = new ModalBuilder()
        .setCustomId(`modal_redeem_create_${code}`)
        .setTitle("Create New Bot Subscription");

      const botIdInput = new TextInputBuilder()
        .setCustomId("botId")
        .setLabel("Bot Application ID (Client ID)")
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setMinLength(15)
        .setMaxLength(25);

      const tokenInput = new TextInputBuilder()
        .setCustomId("token")
        .setLabel("Bot Token")
        .setStyle(TextInputStyle.Short) // Should be short, tokens are 1 line
        .setRequired(true);

      const serverIdInput = new TextInputBuilder()
        .setCustomId("serverId")
        .setLabel("Server ID (Where bot will live)")
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setValue(interaction.guildId || ""); // Default to current guild

      const row1 = new ActionRowBuilder().addComponents(botIdInput);
      const row2 = new ActionRowBuilder().addComponents(tokenInput);
      const row3 = new ActionRowBuilder().addComponents(serverIdInput);

      modal.addComponents(row1, row2, row3);
      await interaction.showModal(modal);
    }

    if (customId.startsWith("redeem_extend_")) {
      const code = customId.replace("redeem_extend_", "");

      // Get user's bots
      const userSubs =
        await mainController.subscriptionManager.getUserSubscriptions(
          interaction.user.id,
        );

      if (userSubs.length === 0) {
        return interaction.reply({
          content: "❌ You do not have any existing bots to extend.",
          flags: MessageFlags.Ephemeral,
        });
      }

      // Create Select Menu
      const select = new StringSelectMenuBuilder()
        .setCustomId(`select_redeem_extend_${code}`)
        .setPlaceholder("Select a bot to extend")
        .addOptions(
          userSubs.map((sub) => ({
            label: `Bot ID: ${sub.botId}`,
            description: `Expires: ${sub.endDate}`,
            value: sub.botId,
          })),
        );

      const row = new ActionRowBuilder().addComponents(select);

      await interaction.reply({
        content: "Select the bot you want to extend:",
        components: [row],
        flags: MessageFlags.Ephemeral,
      });
    }
  }

  // === MODALS ===
  if (interaction.isModalSubmit()) {
    if (customId.startsWith("modal_redeem_create_")) {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const code = customId.replace("modal_redeem_create_", "");

      const botId = interaction.fields.getTextInputValue("botId");
      const token = interaction.fields.getTextInputValue("token");
      const serverId = interaction.fields.getTextInputValue("serverId");

      try {
        // 1. Redeem Code
        const licenseResult =
          await mainController.licenseManager.validateAndUseLicense(
            code,
            interaction.user.id,
          );

        // 2. Create Subscription
        const newSubscription =
          await mainController.subscriptionManager.createSubscription(
            botId,
            serverId,
            interaction.user.id,
            licenseResult.duration,
          );

        // 3. Save Token
        const tokens = (await DatabaseService.get("tokens", "list")) || [];
        // Check if exists
        const existingIndex = tokens.findIndex((t) => t.botId === botId);
        if (existingIndex !== -1) {
          tokens[existingIndex].token = token;
        } else {
          tokens.push({ botId, token, serverId });
        }
        await DatabaseService.set("tokens", "list", tokens);

        // 4. Create Default Profile
        await mainController.botProfileManager.updateBotName(
          botId,
          "Music Bot",
        ); // Sets default entry

        // 5. Start the bot locally
        // We pass the full newSubscription object so BotManager has everything it needs (startDate, endDate, etc)
        await mainController.subControllerManager.startBotInServer(
          botId,
          serverId,
          newSubscription,
        );
        // Wait, startBotInServer sends a command.
        // The SubController will fetch the new subscription from DB when it receives START_BOT?
        // Yes, BotManager in SubController calls _getServerSubscriptions.
        // So we just need to send the signal.

        await interaction.editReply(
          `✅ **Success!**\nBot Created & Subscription Activated!\nID: \`${botId}\`\nDuration: \`${licenseResult.duration}\`\n\nCommand sent to server. Bot should start shortly.`,
        );
      } catch (error) {
        console.error(error);
        await interaction.editReply(`❌ Error: ${error.message}`);
      }
    }
  }

  // === SELECT MENUS ===
  if (interaction.isStringSelectMenu()) {
    if (customId.startsWith("select_redeem_extend_")) {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const code = customId.replace("select_redeem_extend_", "");
      const botId = interaction.values[0];

      try {
        // 1. Redeem Code
        const licenseResult =
          await mainController.licenseManager.validateAndUseLicense(
            code,
            interaction.user.id,
          );

        // 2. Extend Subscription
        await mainController.subscriptionManager.extendSubscription(
          botId,
          licenseResult.duration,
        );

        await interaction.editReply(
          `✅ **Success!**\nSubscription extended by \`${licenseResult.duration}\`!`,
        );
      } catch (error) {
        console.error(error);
        await interaction.editReply(`❌ Error: ${error.message}`);
      }
    }
  }
}
