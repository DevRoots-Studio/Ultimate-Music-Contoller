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

      try {
        // 1. Validate License (Without consuming it)
        const license = await mainController.licenseService.validateRedeemableCode(
          code,
        );

        // 2. Check Token Stock
        const availableToken =
          await mainController.tokenManager.getAvailableToken();
        if (!availableToken) {
          return interaction.reply({
            content:
              "❌ **System Out of Tokens!** Please contact an administrator to add more music bots to the stock pool.",
            flags: MessageFlags.Ephemeral,
          });
        }

        const maxBots = license.maxBots || 1;

        // Show Modal
        const modal = new ModalBuilder()
          .setCustomId(`modal_stock_redeem_create_${code}`)
          .setTitle("Activate New Subscription");

        const serverIdInput = new TextInputBuilder()
          .setCustomId("serverId")
          .setLabel("Target Server ID")
          .setPlaceholder("Where will these bots be used?")
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setValue(interaction.guildId || "");

        const botCountInput = new TextInputBuilder()
          .setCustomId("botQuantity")
          .setLabel("Number of Music Bots")
          .setPlaceholder(`How many bots? (Max: ${maxBots})`)
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setValue(String(maxBots));

        const ownerIdInput = new TextInputBuilder()
          .setCustomId("ownerId")
          .setLabel("Subscription Owner (User ID)")
          .setPlaceholder("Who will own this subscription?")
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setValue(interaction.user.id);

        modal.addComponents(
          new ActionRowBuilder().addComponents(serverIdInput),
          new ActionRowBuilder().addComponents(botCountInput),
          new ActionRowBuilder().addComponents(ownerIdInput),
        );
        await interaction.showModal(modal);
      } catch (error) {
        await mainController.auditManager.log({
          category: "redeems",
          action: "Redeem validation failed",
          userId: interaction.user.id,
          status: "failed",
          details: { code, reason: error.message },
        });
        if (mainController.notificationService) {
          mainController.notificationService
            .notifyCodeRedeemFailed(
              interaction.user.id,
              error.message,
              code,
            )
            .catch(() => {});
        }
        return interaction.reply({
          content: `❌ **Validation Error:** ${error.message}`,
          flags: MessageFlags.Ephemeral,
        });
      }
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
      const botQuantityText =
        interaction.fields.getTextInputValue("botQuantity");
      const ownerId =
        interaction.fields.getTextInputValue("ownerId") || interaction.user.id;
      const botQuantity = parseInt(botQuantityText) || 1;

      let sub = null;
      let assignedBots = [];
      let isLicenseUsed = false;
      let usageId = null;
      let consumedLicense = null;

      try {
        // 1. Validate license for the beneficiary owner
        const licenseResult =
          await mainController.licenseService.validateRedeemableCode(
            code,
            ownerId,
          );

        if (botQuantity > licenseResult.maxBots) {
          throw new Error(
            `This license only allows up to ${licenseResult.maxBots} bots.`,
          );
        }
        if (botQuantity <= 0) {
          throw new Error("Bot quantity must be at least 1.");
        }

        // 1.5. Stock Check: Ensure we have enough tokens before consuming license
        const stockStatus = await mainController.tokenManager.getStockStatus();
        if (stockStatus.available < botQuantity) {
          throw new Error(
            `Insufficient bot stock! We only have ${stockStatus.available} bots available, but you requested ${botQuantity}. Please contact an administrator.`,
          );
        }

        // 2. Create the subscription first so license usage is linked correctly
        sub =
          await mainController.subscriptionManager.createSubscriptionContainer(
            ownerId,
            serverId,
            licenseResult.duration,
            botQuantity, // Use requested quantity
          );

        // 3. Consume the license against the new subscription
        consumedLicense =
          await mainController.licenseService.consumeForCreate({
            code,
            actorUserId: interaction.user.id,
            beneficiaryUserId: ownerId,
            subscriptionId: sub.id,
            maxBots: botQuantity,
          });
        isLicenseUsed = true;
        usageId = consumedLicense.usageId;

        // 4. Link Bots & Mark Tokens as Used
        for (let i = 0; i < botQuantity; i++) {
          const stockToken =
            await mainController.tokenManager.getAvailableToken();
          if (!stockToken) {
            // This shouldn't happen due to our pre-check, but safety first
            if (i === 0) throw new Error("No tokens available in stock.");
            break;
          }

          const botId = stockToken.client_id;
          assignedBots.push(botId);

          await mainController.subscriptionManager.addBotToSubscription(
            sub.id,
            botId,
            serverId,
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

          // Log token usage
          await mainController.auditManager.log({
            category: "tokens",
            action: "Bot Assigned to Subscription",
            userId: ownerId,
            botId: botId,
            details: { subscriptionId: sub.id, serverId },
          });
        }

        // 7. Notification
        await mainController.notificationService.notifyBotCreated(
          assignedBots[0], // Primary bot for notification
          interaction.user.id,
          consumedLicense.duration,
        );

        // Audit Log: Success
        await mainController.auditManager.log({
          category: "redeems",
          action: "Subscription Activated",
          userId: ownerId,
          serverId: serverId,
          details: {
            code,
            duration: consumedLicense.duration,
            botCount: assignedBots.length,
            botIds: assignedBots,
            actorUserId: interaction.user.id,
            beneficiaryUserId: ownerId,
          },
        });

        const successContainer = new ContainerBuilder()
          .setAccentColor(Colors.Green)
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent("## ✅ Activation Successful!"),
            new TextDisplayBuilder().setContent(
              `Your new subscription has been activated with **${assignedBots.length}/${licenseResult.maxBots}** bots!\n\n` +
                `**Primary Bot ID:** \`${assignedBots[0]}\`\n` +
                `**Owner:** <@${ownerId}>\n` +
                `**Duration:** \`${consumedLicense.duration}\`\n` +
                `**Server:** \`${serverId}\`\n\n` +
                `You can manage all bots via the \`/dashboard\`.`,
            ),
          );

        await interaction.editReply({
          components: [successContainer],
          flags: MessageFlags.IsComponentsV2,
        });
      } catch (error) {
        logger.error(
          "Stock redeem failed, starting rollback",
          "redeemHandler",
          error,
        );

        // --- ROLLBACK LOGIC ---
        try {
          // 1. Stop and release bots
          for (const botId of assignedBots) {
            await mainController.subControllerManager
              .stopBotInServer(botId)
              .catch((err) =>
                logger.debug(
                  `Rollback stopBot error: ${err.message}`,
                  "redeemHandler",
                ),
              );
            await mainController.tokenManager
              .releaseTokenFromBot(botId)
              .catch((err) =>
                logger.debug(
                  `Rollback releaseToken error: ${err.message}`,
                  "redeemHandler",
                ),
              );
          }

          // 2. Delete subscription container
          if (sub) {
            await mainController.subscriptionManager
              .deleteSubscriptionContainer(sub.id)
              .catch((err) =>
                logger.debug(
                  `Rollback deleteSub error: ${err.message}`,
                  "redeemHandler",
                ),
              );
          }

          // 3. Revert license usage
          if (isLicenseUsed) {
            await mainController.licenseService
              .rollbackConsumption({
                usageId,
                code,
                beneficiaryUserId: ownerId,
              })
              .catch((err) =>
                logger.debug(
                  `Rollback revertLicense error: ${err.message}`,
                "redeemHandler",
              ),
              );
          }
        } catch (rollbackError) {
          logger.error(
            "Rollback failed critical error",
            "redeemHandler",
            rollbackError,
          );
        }

        // Audit Log: Failure
        await mainController.auditManager.log({
          category: "redeems",
          action: "Subscription Activation Failed (Rolled Back)",
          userId: interaction.user.id,
          serverId: serverId,
          status: "failed",
          details: {
            code,
            error: error.message,
            actorUserId: interaction.user.id,
            beneficiaryUserId: ownerId,
            usageId,
          },
        });

        await interaction.editReply(
          `❌ **Redemption Failed:** ${error.message}\nAny changes have been rolled back.`,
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
      let usageId = null;
      let beneficiaryUserId = interaction.user.id;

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
        beneficiaryUserId = sub.owner_id || sub.ownerId || interaction.user.id;

        // 3. Redeem
        const redeemResult =
          await mainController.licenseService.consumeForExtend({
            code,
            actorUserId: interaction.user.id,
            beneficiaryUserId,
            subscriptionId: sub.id,
          });
        usageId = redeemResult.usageId;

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
        if (usageId) {
          await mainController.licenseService
            .rollbackConsumption({
              usageId,
              code,
              beneficiaryUserId,
            })
            .catch(() => {});
        }
        await mainController.auditManager.log({
          category: "redeems",
          action: "Redeem extend failed",
          userId: interaction.user.id,
          status: "failed",
          details: {
            code,
            subId,
            reason: error.message,
            usageId,
            beneficiaryUserId,
          },
        });
        if (mainController.notificationService) {
          mainController.notificationService
            .notifyCodeRedeemFailed(
              interaction.user.id,
              error.message,
              code,
            )
            .catch(() => {});
        }
        await interaction.editReply(`❌ **Error:** ${error.message}`);
      }
    }
  }
}
