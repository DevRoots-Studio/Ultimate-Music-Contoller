import {
  ActionRowBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  StringSelectMenuBuilder,
  MessageFlags,
  ButtonBuilder,
  ButtonStyle,
} from "discord.js";
import logger from "../../../shared/utils/logger.js";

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

      // Show Modal for the first bot
      const modal = new ModalBuilder()
        .setCustomId(`modal_redeem_create_${code}`)
        .setTitle("Create New Bot Subscription");

      const botIdInput = new TextInputBuilder()
        .setCustomId("botId")
        .setLabel("Bot Application ID (Client ID)")
        .setPlaceholder("e.g. 123456789012345678")
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setMinLength(15)
        .setMaxLength(25);

      const tokenInput = new TextInputBuilder()
        .setCustomId("token")
        .setLabel("Bot Token")
        .setPlaceholder("Paste token here...")
        .setStyle(TextInputStyle.Short)
        .setRequired(true);

      const serverIdInput = new TextInputBuilder()
        .setCustomId("serverId")
        .setLabel("Server ID")
        .setPlaceholder("The ID of the server where the bot will be")
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setValue(interaction.guildId || "");

      modal.addComponents(
        new ActionRowBuilder().addComponents(botIdInput),
        new ActionRowBuilder().addComponents(tokenInput),
        new ActionRowBuilder().addComponents(serverIdInput),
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
          content: "❌ You do not have any existing subscriptions to extend.",
          flags: MessageFlags.Ephemeral,
        });
      }

      // If only one sub, skip selection if it's the 1:1 old style, but for consistency let's usually show selection
      const select = new StringSelectMenuBuilder()
        .setCustomId(`select_redeem_extend_${code}`)
        .setPlaceholder("Select a subscription to extend")
        .addOptions(
          userSubs.map((sub) => {
            const botCount = sub.bots ? sub.bots.length : sub.botId ? 1 : 0;
            return {
              label: `Sub ID: ${sub.id.substring(0, 15)}...`,
              description: `Bots: ${botCount}/${sub.max_bots || 1} | Expires: ${new Date(sub.end_date || sub.endDate).toLocaleDateString()}`,
              value: sub.id,
            };
          }),
        );

      const row = new ActionRowBuilder().addComponents(select);

      await interaction.reply({
        content: "Select the subscription you want to extend/upgrade:",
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
        // 1. Check for token collision
        const existingBotIdForToken =
          await mainController.tokenManager.getTokenByValue(token);
        if (existingBotIdForToken && existingBotIdForToken !== botId) {
          throw new Error(
            `This token is already assigned to bot ID: \`${existingBotIdForToken}\`. Please use a different token or update that bot instead.`,
          );
        }

        // 2. Validate Code (to get max_bots and duration)
        // We look it up again to be sure
        const licenses = await mainController.licenseManager.getAllLicenses();
        const license = licenses.find((l) => l.code === code);
        if (!license) throw new Error("License code not found.");

        const maxBots = license.maxBotsPerUse || license.max_bots_per_use || 1;

        // 3. Redeem Code (Commit to using it)
        const redeemResult =
          await mainController.licenseManager.validateAndUseLicense(
            code,
            interaction.user.id,
          );

        // 4. Create Subscription Container
        const sub =
          await mainController.subscriptionManager.createSubscriptionContainer(
            interaction.user.id,
            serverId,
            redeemResult.duration,
            maxBots,
          );

        // 5. Add Bot to Container
        await mainController.subscriptionManager.addBotToSubscription(
          sub.id,
          botId,
        );

        // 6. Save Token
        await mainController.tokenManager.setToken(botId, token, serverId);

        // 7. Initialize Profile
        const botUser = await client.users.fetch(botId).catch(() => null);
        await mainController.botProfileManager.updateBotProfile(botId, {
          name: botUser?.username || "Music Bot",
          avatarUrl: botUser?.displayAvatarURL() || "",
          activity: "DevRoots Studio",
          permChannelId: "",
        });

        // 8. Start Bot
        await mainController.subControllerManager.startBotInServer(
          botId,
          serverId,
          sub,
        );

        // 9. Notify
        await mainController.notificationService.notifyBotCreated(
          botId,
          interaction.user.id,
          redeemResult.duration,
        );

        await interaction.editReply({
          content: `✅ **Success!** Subscription created with limit of **${maxBots}** bot(s)!\nFirst bot \`${botId}\` has been activated.`,
        });
      } catch (error) {
        logger.error("Redeem create failed", "redeemHandler", error);
        await interaction.editReply(`❌ **Error:** ${error.message}`);
      }
    }
  }

  // === SELECT MENUS ===
  if (interaction.isStringSelectMenu()) {
    if (customId.startsWith("select_redeem_extend_")) {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const code = customId.replace("select_redeem_extend_", "");
      const subId = interaction.values[0];

      try {
        // 1. Get license info
        const licenses = await mainController.licenseManager.getAllLicenses();
        const license = licenses.find((l) => l.code === code);
        if (!license) throw new Error("License not found.");

        const newMaxBots =
          license.maxBotsPerUse || license.max_bots_per_use || 1;

        // 2. Lookup sub
        const sub =
          await mainController.subscriptionManager.getSubscription(subId);
        if (!sub) throw new Error("Subscription not found.");

        // 3. Redeem
        const redeemResult =
          await mainController.licenseManager.validateAndUseLicense(
            code,
            interaction.user.id,
            sub.id,
          );

        // 4. Extend & Upgrade
        await mainController.subscriptionManager.extendSubscription(
          sub.id,
          redeemResult.duration,
        );

        // Upgrade bot limit if the new license has a higher limit
        if (newMaxBots > (sub.max_bots || 1)) {
          mainController.sqliteService.run(
            "UPDATE subscriptions SET max_bots = ? WHERE id = ?",
            [newMaxBots, sub.id],
          );
        }

        await interaction.editReply(
          `✅ **Subscription Updated!**\nExtended by \`${redeemResult.duration}\`.\nBot Limit: \`${Math.max(newMaxBots, sub.max_bots || 1)}\`.`,
        );
      } catch (error) {
        logger.error("Redeem extend failed", "redeemHandler", error);
        await interaction.editReply(`❌ **Error:** ${error.message}`);
      }
    }
  }
}
