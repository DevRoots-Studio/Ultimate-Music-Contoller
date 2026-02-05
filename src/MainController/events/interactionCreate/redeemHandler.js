import {
  ActionRowBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  StringSelectMenuBuilder,
  MessageFlags,
  LabelBuilder,
} from "discord.js";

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

      modal.addLabelComponents(
        new LabelBuilder()
          .setLabel("Bot Application ID (Client ID)")
          .setDescription("The Client ID of the bot you want to add.")
          .setTextInputComponent(
            new TextInputBuilder()
              .setCustomId("botId")
              .setStyle(TextInputStyle.Short)
              .setRequired(true)
              .setMinLength(15)
              .setMaxLength(25),
          ),
      );

      modal.addLabelComponents(
        new LabelBuilder()
          .setLabel("Bot Token")
          .setDescription("The token of the bot you want to add.")
          .setTextInputComponent(
            new TextInputBuilder()
              .setCustomId("token")
              .setStyle(TextInputStyle.Short)
              .setRequired(true),
          ),
      );

      modal.addLabelComponents(
        new LabelBuilder()
          .setLabel("Server ID")
          .setDescription("The Server ID where the bot will be added.")
          .setTextInputComponent(
            new TextInputBuilder()
              .setCustomId("serverId")
              .setStyle(TextInputStyle.Short)
              .setRequired(true)
              .setValue(interaction.guildId || ""),
          ),
      );

      await interaction.showModal(modal);
    }

    if (customId.startsWith("redeem_extend_")) {
      const code = customId.replace("redeem_extend_", "");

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

    if (customId.startsWith("confirm_redeem_migrate_")) {
      const parts = customId.split("_");
      // Format: confirm_redeem_migrate_oldId_newId_code_base64Token_serverId
      const oldId = parts[3];
      const newId = parts[4];
      const code = parts[5];
      const token = Buffer.from(parts[6], "base64").toString();
      const serverId = parts[7];

      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      try {
        // 1. Migrate Existing Data
        await mainController.tokenManager.migrateBotData(oldId, newId, token);

        // 2. Redeem the new license
        const licenseResult =
          await mainController.licenseManager.validateAndUseLicense(
            code,
            interaction.user.id,
          );

        // 3. Update the (now migrated) subscription with new time
        const updatedSub =
          await mainController.subscriptionManager.extendSubscription(
            newId,
            licenseResult.duration,
          );

        // 4. Update Server ID just in case it was changed in the modal
        await mainController.tokenManager.setToken(newId, token, serverId);

        await interaction.editReply(
          `✅ **Migration & Activation Successful!**\nData moved to \`${newId}\` and subscription extended by \`${licenseResult.duration}\`!\n\nYou can now start your bot from the dashboard.`,
        );
      } catch (error) {
        await interaction.editReply(`❌ Error: ${error.message}`);
      }
    }

    if (customId === "cancel_redeem") {
      await interaction.reply({
        content: "Operation cancelled.",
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
        // 1. Check for token collision BEFORE using the license
        const existingBotIdForToken =
          await mainController.tokenManager.getTokenByValue(token);

        if (existingBotIdForToken && existingBotIdForToken !== botId) {
          const existingSub =
            await mainController.subscriptionManager.getSubscription(
              existingBotIdForToken,
            );
          const isActive = existingSub && existingSub.status === "active";

          const confirmRow = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
              .setCustomId(
                `confirm_redeem_migrate_${existingBotIdForToken}_${botId}_${code}_${Buffer.from(token).toString("base64")}_${serverId}`,
              )
              .setLabel("I Know, Transfer Data & Use License")
              .setStyle(ButtonStyle.Danger),
            new ButtonBuilder()
              .setCustomId("cancel_redeem")
              .setLabel("Wait, let me check")
              .setStyle(ButtonStyle.Secondary),
          );

          return interaction.editReply({
            content: `⚠️ **Token in Use!**\nThis token is already assigned to bot ID: \`${existingBotIdForToken}\`.\n${isActive ? "That bot has an **active** subscription." : "That bot's subscription has expired."}\n\nDo you want to **Replace** that bot and **Transfer** its data to \`${botId}\`? The new license from code \`${code}\` will be applied to the transferred subscription.`,
            components: [confirmRow],
          });
        }

        // 2. Redeem Code
        const licenseResult =
          await mainController.licenseManager.validateAndUseLicense(
            code,
            interaction.user.id,
          );

        // 3. Create/Update Subscription
        const newSubscription =
          await mainController.subscriptionManager.createSubscription(
            botId,
            serverId,
            interaction.user.id,
            licenseResult.duration,
          );

        // 4. Save Token (Handles collision internally now too)
        await mainController.tokenManager.setToken(botId, token, serverId);

        // 5. Create Default Profile
        const botUser = await client.users.fetch(botId).catch(() => null);

        await mainController.botProfileManager.updateBotProfile(botId, {
          name: "DevRoots Music Bot",
          avatarUrl: botUser?.displayAvatarURL() || "",
          activity: "DevRoots Studio",
          permChannelId: "",
        });

        // 5. Start the bot locally

        await mainController.subControllerManager.startBotInServer(
          botId,
          serverId,
          newSubscription,
        );

        // 6. Send notification to user
        await mainController.notificationService.notifyBotCreated(
          botId,
          interaction.user.id,
          licenseResult.duration,
        );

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
        const updatedSubscription =
          await mainController.subscriptionManager.extendSubscription(
            botId,
            licenseResult.duration,
          );

        // 3. Send notification to user
        await mainController.notificationService.notifySubscriptionExtended(
          botId,
          interaction.user.id,
          licenseResult.duration,
          updatedSubscription.endDate,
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
