import {
  ActionRowBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  ContainerBuilder,
  Colors,
  SectionBuilder,
  ThumbnailBuilder,
  TextDisplayBuilder,
  LabelBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  ChannelType,
  SeparatorBuilder,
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
        `,
    )
    .setThumbnail(profile.avatarUrl || null)
    .setColor("Green");

  const container = new ContainerBuilder()
    .setAccentColor(Colors.Green)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `## Control Panel: ${profile.name || "Music Bot"}`,
      ),
    )
    .addSeparatorComponents(new SeparatorBuilder());
  if (profile.avatarUrl) {
    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(
          `
**ID:** \`${botId}\`
**Status:** ${sub.status.toUpperCase()}
**Expires:** <t:${Math.floor(new Date(sub.endDate).getTime() / 1000)}:R>
**Server:** \`${sub.serverId}\`

Use the buttons below to control this bot.
        `,
        )
        .setThumbnailAccessory(
          new ThumbnailBuilder().setURL(profile.avatarUrl),
        ),
    );
  } else {
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`
**ID:** \`${botId}\`
**Status:** ${sub.status.toUpperCase()}
**Expires:** <t:${Math.floor(new Date(sub.endDate).getTime() / 1000)}:R>
**Server:** \`${sub.serverId}\`

Use the buttons below to control this bot.
        `),
    );
  }
  container.addSeparatorComponents(new SeparatorBuilder());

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

  container.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      startBtn,
      stopBtn,
      restartBtn,
      editBtn,
    ),
  );

  await interaction.editReply({
    components: [container],
    flags: MessageFlags.IsComponentsV2,
  });
}

async function handleBotAction(interaction, mainController, botId, action) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    const sub = await mainController.subscriptionManager.getSubscription(botId);
    if (!sub) throw new Error("Subscription not found");

    if (sub.ownerId !== interaction.user.id) throw new Error("Not your bot");

    if (action === "START") {
      await mainController.subControllerManager.startBotInServer(
        botId,
        sub.serverId,
        sub,
      );
      await interaction.editReply("✅ **Start** command sent.");
    } else if (action === "STOP") {
      await mainController.subControllerManager.stopBotInServer(botId);
      await interaction.editReply("✅ **Stop** command sent.");
    } else if (action === "RESTART") {
      await mainController.subControllerManager.restartBotInServer(
        botId,
        sub.serverId,
      );
      await interaction.editReply("✅ **Restart** command sent.");
    }
  } catch (error) {
    await interaction.editReply(`❌ Error: ${error.message}`);
  }
}

async function showEditModal(interaction, mainController, botId) {
  // NOTE: We cannot deferReply if we want to show a Modal

  try {
    const profile = await mainController.botProfileManager.getBotProfile(botId);

    // --- Fetch Channels from Remote Bot ---
    // Access the bot manager logic
    const botManager =
      mainController.subControllerManager.localSubController?.botManager;

    let channelOptions = [];

    if (botManager) {
      const musicBot = botManager.getBot(botId);
      if (musicBot && musicBot.isOnline()) {
        const guild = musicBot.client.guilds.cache.get(
          musicBot.config.serverId,
        );
        if (guild) {
          const channels = guild.channels.cache.filter(
            (c) => c.type === ChannelType.GuildVoice,
          );
          // Sort and limit to 25 (select menu limit)
          channelOptions = channels
            .sorted((a, b) => a.position - b.position)
            .first(25)
            .map((c) =>
              new StringSelectMenuOptionBuilder()
                .setLabel(c.name.substring(0, 100))
                .setValue(c.id)
                .setDescription(`ID: ${c.id}`)
                .setDefault(c.id === profile.permChannelId),
            );
        }
      }
    }

    if (channelOptions.length === 0) {
      channelOptions.push(
        new StringSelectMenuOptionBuilder()
          .setLabel("No Channels Found / Bot Offline")
          .setValue("none")
          .setDescription("Bot must be online to fetch channels")
          .setEmoji("⚠️"),
      );
    }
    // ----------------------------------------

    const modal = new ModalBuilder()
      .setCustomId(`modal_edit_bot_${botId}`)
      .setTitle("Edit Bot Profile");

    modal.addLabelComponents(
      new LabelBuilder()
        .setLabel("Bot Name")
        .setDescription("Leave it as it is if you don't want to change it.")
        .setTextInputComponent(
          new TextInputBuilder()
            .setCustomId("name")
            .setStyle(TextInputStyle.Short)
            .setValue(profile.name || "")
            .setRequired(false),
        ),
    );
    modal.addLabelComponents(
      new LabelBuilder()
        .setLabel("Bot Avatar")
        .setDescription("Leave it as it is if you don't want to change it.")
        .setTextInputComponent(
          new TextInputBuilder()
            .setCustomId("avatarUrl")
            .setStyle(TextInputStyle.Short)
            .setValue(profile.avatarUrl || "")
            .setRequired(false),
        ),
    );

    modal.addLabelComponents(
      new LabelBuilder()
        .setLabel("Bot Activity")
        .setDescription("Leave it as it is if you don't want to change it.")
        .setTextInputComponent(
          new TextInputBuilder()
            .setCustomId("activity")
            .setStyle(TextInputStyle.Short)
            .setValue(profile.activity || "")
            .setRequired(false),
        ),
    );

    // Channel Select (Replaces ChannelSelectMenu with StringSelectMenu)
    modal.addLabelComponents(
      new LabelBuilder()
        .setLabel("Bot Channel")
        .setDescription("Select the voice channel")
        .setStringSelectMenuComponent(
          new StringSelectMenuBuilder()
            .setCustomId("permChannelId")
            .setPlaceholder("Select a channel")
            .addOptions(channelOptions)
            .setDisabled(channelOptions[0].data.value === "none"),
        ),
    );

    await interaction.showModal(modal);
  } catch (error) {
    console.error("Error showing edit modal:", error);
    // Since we can't show modal anymore if it failed, try to reply nicely
    if (!interaction.replied) {
      await interaction.reply({
        content: `❌ Error opening modal: ${error.message}`,
        flags: MessageFlags.Ephemeral,
      });
    }
  }
}

/**
 * @param {import("discord.js").ModalSubmitInteraction} interaction
 * @param {MainController} mainController
 * @param {string} botId
 */
async function handleEditSubmit(interaction, mainController, botId) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const profile = await mainController.botProfileManager.getBotProfile(botId);

  try {
    const name = interaction.fields.getTextInputValue("name");
    const avatarUrl = interaction.fields.getTextInputValue("avatarUrl");
    const activity = interaction.fields.getTextInputValue("activity");

    // Retrieve Select Menu Value
    // interaction.fields is ModalSubmitFields.
    // We access the field by customId. For SelectMenus, we check the values array.
    let permChannelId = null;
    try {
      const field = interaction.fields.fields.get("permChannelId");
      if (field && field.values && field.values.length > 0) {
        permChannelId = field.values[0];
      }
    } catch (e) {
      // Fallback or ignore
    }

    if (name && name !== profile.name)
      await mainController.botProfileManager.updateBotName(botId, name);

    if (avatarUrl && avatarUrl !== profile.avatarUrl)
      await mainController.botProfileManager.updateBotAvatar(botId, avatarUrl);

    if (activity && activity !== profile.activity)
      await mainController.botProfileManager.updateBotActivity(botId, activity);

    if (
      permChannelId &&
      permChannelId !== "none" &&
      permChannelId !== profile.permChannelId
    )
      await mainController.botProfileManager.updatePermChannel(
        botId,
        permChannelId,
      );

    await interaction.editReply(
      "✅ **Profile Updated!** changes will reflect shortly.",
    );
  } catch (error) {
    await interaction.editReply(`❌ Error updating profile: ${error.message}`);
  }
}
