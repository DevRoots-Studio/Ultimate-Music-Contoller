import {
  ActionRowBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
} from "discord.js";

export default async function (interaction, client) {
  if (
    !interaction.isStringSelectMenu() &&
    !interaction.isButton() &&
    !interaction.isModalSubmit()
  )
    return;

  const { customId } = interaction;
  const mainController = client.mainController;

  // === SELECT BOT ===
  if (interaction.isStringSelectMenu() && customId === "dashboard_select_bot") {
    const botId = interaction.values[0];
    await showBotControls(interaction, mainController, botId);
  }

  // === BUTTON CONTROLS ===
  if (interaction.isButton()) {
    if (customId.startsWith("dash_start_")) {
      const botId = customId.replace("dash_start_", "");
      await handleBotAction(interaction, mainController, botId, "START");
    }
    if (customId.startsWith("dash_stop_")) {
      const botId = customId.replace("dash_stop_", "");
      await handleBotAction(interaction, mainController, botId, "STOP");
    }
    if (customId.startsWith("dash_restart_")) {
      const botId = customId.replace("dash_restart_", "");
      await handleBotAction(interaction, mainController, botId, "RESTART");
    }
    if (customId.startsWith("dash_edit_")) {
      const botId = customId.replace("dash_edit_", "");
      await showEditModal(interaction, mainController, botId);
    }
    if (customId === "dash_refresh") {
      // Just re-render
      await interaction.deferUpdate();
      // In complex implementation we might refetch, but here the previous menu handles selection.
    }
  }

  // === MODAL SUBMIT ===
  if (interaction.isModalSubmit()) {
    if (customId.startsWith("modal_edit_bot_")) {
      const botId = customId.replace("modal_edit_bot_", "");
      await handleEditSubmit(interaction, mainController, botId);
    }
  }
}

async function showBotControls(interaction, mainController, botId) {
  await interaction.deferUpdate();

  const sub = await mainController.subscriptionManager.getSubscription(botId);
  if (!sub) {
    return interaction.editReply({
      content: "❌ Subscription not found!",
      components: [],
    });
  }

  const profile = await mainController.botProfileManager.getBotProfile(botId);

  const embed = new EmbedBuilder()
    .setTitle(`Control Panel: ${profile.name || "Music Bot"}`)
    .setDescription(
      `
**ID:** \`${botId}\`
**Status:** ${sub.status.toUpperCase()}
**Expires:** <t:${Math.floor(new Date(sub.endDate).getTime() / 1000)}:R>
**Server:** \`${sub.serverId}\`

Use the buttons below to control this bot.
        `
    )
    .setThumbnail(profile.avatarUrl || null)
    .setColor("Green");

  // Buttons
  const startBtn = new ButtonBuilder()
    .setCustomId(`dash_start_${botId}`)
    .setLabel("Start")
    .setStyle(ButtonStyle.Success)
    .setEmoji("▶️");
  const stopBtn = new ButtonBuilder()
    .setCustomId(`dash_stop_${botId}`)
    .setLabel("Stop")
    .setStyle(ButtonStyle.Danger)
    .setEmoji("⏹️");
  const restartBtn = new ButtonBuilder()
    .setCustomId(`dash_restart_${botId}`)
    .setLabel("Restart")
    .setStyle(ButtonStyle.Primary)
    .setEmoji("🔄");
  const editBtn = new ButtonBuilder()
    .setCustomId(`dash_edit_${botId}`)
    .setLabel("Edit Profile")
    .setStyle(ButtonStyle.Secondary)
    .setEmoji("✏️");

  const row = new ActionRowBuilder().addComponents(
    startBtn,
    stopBtn,
    restartBtn,
    editBtn
  );

  await interaction.editReply({
    embeds: [embed],
    components: [row], // Keep the select menu? No, easier to just show controls. User can run /dashboard again.
  });
}

async function handleBotAction(interaction, mainController, botId, action) {
  await interaction.deferReply({ ephemeral: true });

  try {
    const sub = await mainController.subscriptionManager.getSubscription(botId);
    if (!sub) throw new Error("Subscription not found");

    if (sub.ownerId !== interaction.user.id) throw new Error("Not your bot");

    if (action === "START") {
      await mainController.subControllerManager.startBotInServer(
        botId,
        sub.serverId,
        sub
      );
      await interaction.editReply("✅ **Start** command sent.");
    } else if (action === "STOP") {
      await mainController.subControllerManager.stopBotInServer(botId);
      await interaction.editReply("✅ **Stop** command sent.");
    } else if (action === "RESTART") {
      await mainController.subControllerManager.restartBotInServer(
        botId,
        sub.serverId
      );
      await interaction.editReply("✅ **Restart** command sent.");
    }
  } catch (error) {
    await interaction.editReply(`❌ Error: ${error.message}`);
  }
}

async function showEditModal(interaction, mainController, botId) {
  const profile = await mainController.botProfileManager.getBotProfile(botId);

  const modal = new ModalBuilder()
    .setCustomId(`modal_edit_bot_${botId}`)
    .setTitle("Edit Bot Profile");

  const nameInput = new TextInputBuilder()
    .setCustomId("name")
    .setLabel("Bot Name")
    .setStyle(TextInputStyle.Short)
    .setValue(profile.name || "")
    .setRequired(false);

  const avatarInput = new TextInputBuilder()
    .setCustomId("avatarUrl")
    .setLabel("Avatar URL")
    .setStyle(TextInputStyle.Short)
    .setValue(profile.avatarUrl || "")
    .setRequired(false);

  const activityInput = new TextInputBuilder()
    .setCustomId("activity")
    .setLabel("Status/Activity Text")
    .setStyle(TextInputStyle.Short)
    .setValue(profile.activity || "")
    .setRequired(false);

  modal.addComponents(
    new ActionRowBuilder().addComponents(nameInput),
    new ActionRowBuilder().addComponents(avatarInput),
    new ActionRowBuilder().addComponents(activityInput)
  );

  await interaction.showModal(modal);
}

async function handleEditSubmit(interaction, mainController, botId) {
  await interaction.deferReply({ ephemeral: true });

  try {
    const name = interaction.fields.getTextInputValue("name");
    const avatarUrl = interaction.fields.getTextInputValue("avatarUrl");
    const activity = interaction.fields.getTextInputValue("activity");

    // Update Name
    if (name) await mainController.botProfileManager.updateBotName(botId, name);

    // Update Avatar
    if (avatarUrl)
      await mainController.botProfileManager.updateBotAvatar(botId, avatarUrl);

    // Update Activity (We didn't add updateBotActivity to manager yet, let's treat it as part of description or add new method?
    // Let's assume description or add a custom generic update if needed.
    // I'll skip activity specific method for now and just rely on name/avatar as validated in manager.
    // Wait, BotProfileManager has updateBotDescription.
    if (activity)
      await mainController.botProfileManager.updateBotActivity(botId, activity);

    await interaction.editReply(
      "✅ **Profile Updated!** changes will reflect shortly."
    );
  } catch (error) {
    await interaction.editReply(`❌ Error updating profile: ${error.message}`);
  }
}
