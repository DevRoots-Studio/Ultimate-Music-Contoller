import {
  ActionRowBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  StringSelectMenuBuilder,
  MessageFlags,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  Colors,
  TextDisplayBuilder,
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

      // 1. Check Token Stock FIRST
      const availableToken =
        await mainController.tokenManager.getAvailableToken();
      if (!availableToken) {
        return interaction.reply({
          content:
            "❌ **System Out of Tokens!** Please contact an administrator to add more music bots to the stock pool.",
          flags: MessageFlags.Ephemeral,
        });
      }

      // Show Modal for Server ID
      const modal = new ModalBuilder()
        .setCustomId(`modal_stock_redeem_create_${code}`)
        .setTitle("Activate New Music Bot");

      const serverIdInput = new TextInputBuilder()
        .setCustomId("serverId")
        .setLabel("Target Server ID")
        .setPlaceholder("The ID of the server where the bot will be used")
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setValue(interaction.guildId || "");

      modal.addComponents(new ActionRowBuilder().addComponents(serverIdInput));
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
    if (customId.startsWith("modal_stock_redeem_create_")) {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const code = customId.replace("modal_stock_redeem_create_", "");
      const serverId = interaction.fields.getTextInputValue("serverId");

      try {
        // 1. Claim Token from Stock
        const stockToken =
          await mainController.tokenManager.getAvailableToken();
        if (!stockToken) throw new Error("No tokens available in stock.");

        const botId = stockToken.client_id;
        const token = stockToken.token;

        // 2. Validate & Use License
        const licenses = await mainController.licenseManager.getAllLicenses();
        const license = licenses.find((l) => l.code === code);
        if (!license) throw new Error("License code not found.");

        const maxBots = license.maxBotsPerUse || license.max_bots_per_use || 1;
        const redeemResult =
          await mainController.licenseManager.validateAndUseLicense(
            code,
            interaction.user.id,
          );

        // 3. Setup Subscription
        const sub =
          await mainController.subscriptionManager.createSubscriptionContainer(
            interaction.user.id,
            serverId,
            redeemResult.duration,
            maxBots,
          );

        // 4. Link Bot & Mark Token as Used
        await mainController.subscriptionManager.addBotToSubscription(
          sub.id,
          botId,
        );
        await mainController.tokenManager.assignTokenToBot(
          stockToken.id,
          botId,
        );

        // 5. Initialize Profile components
        await mainController.botProfileManager.updateBotProfile(botId, {
          name: `Music Bot ${botId.slice(-4)}`,
          activity: "DevRoots Studio",
        });

        // 6. Start Bot
        await mainController.subControllerManager.startBotInServer(
          botId,
          serverId,
          sub,
        );

        // 7. Notification
        await mainController.notificationService.notifyBotCreated(
          botId,
          interaction.user.id,
          redeemResult.duration,
        );

        const successContainer = new ContainerBuilder()
          .setAccentColor(Colors.Green)
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent("## ✅ Activation Successful!"),
            new TextDisplayBuilder().setContent(
              `Your new music bot has been activated using a system token!\n\n` +
                `**Bot ID:** \`${botId}\`\n` +
                `**Duration:** \`${redeemResult.duration}\`\n` +
                `**Server:** \`${serverId}\`\n\n` +
                `You can manage it via the \`/dashboard\`.`,
            ),
          );

        await interaction.editReply({
          components: [successContainer],
          flags: MessageFlags.IsComponentsV2,
        });
      } catch (error) {
        logger.error("Stock redeem failed", "redeemHandler", error);
        await interaction.editReply(
          `❌ **Redemption Failed:** ${error.message}`,
        );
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

        const extendContainer = new ContainerBuilder()
          .setAccentColor(Colors.Green)
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent("## ✅ Subscription Updated!"),
            new TextDisplayBuilder().setContent(
              `**Extended by:** \`${redeemResult.duration}\`\n` +
                `**New Bot Limit:** \`${Math.max(newMaxBots, sub.max_bots || 1)}\``,
            ),
          );

        await interaction.editReply({
          components: [extendContainer],
          flags: MessageFlags.IsComponentsV2,
        });
      } catch (error) {
        logger.error("Redeem extend failed", "redeemHandler", error);
        await interaction.editReply(`❌ **Error:** ${error.message}`);
      }
    }
  }
}
