import {
  ActionRowBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ButtonBuilder,
  ButtonStyle,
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
import { CAPABILITIES } from "../../services/AuthorizationService.js";

function truncate(value, maxLength) {
  if (!value) {
    return "";
  }

  return value.length > maxLength ? `${value.slice(0, maxLength - 1)}…` : value;
}

function clampSelectOptions(options) {
  return options
    .filter((option) => option && option.label && option.value)
    .slice(0, 25)
    .map((option) => ({
      ...option,
      label: truncate(option.label, 100),
      description: truncate(option.description, 100),
    }));
}

function chunkItems(items, size = 5) {
  const chunks = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

function buildInviteButtonRows(invites) {
  return chunkItems(invites, 5).map((inviteChunk) =>
    new ActionRowBuilder().addComponents(
      ...inviteChunk.map((invite) =>
        new ButtonBuilder()
          .setStyle(ButtonStyle.Link)
          .setLabel(`Invite ${truncate(invite.botName || invite.botId, 60)}`)
          .setURL(invite.inviteUrl),
      ),
    ),
  );
}

function buildInviteTextChunks(title, invites) {
  const lines = [
    title,
    ...invites.map(
      (invite) =>
        `${invite.botName} (${invite.botId})\nSubscription: ${invite.subscriptionId}\nGuild: ${invite.guildId || "Unassigned"}\n${invite.inviteUrl}`,
    ),
  ];
  const chunks = [];
  let currentChunk = "";

  for (const line of lines) {
    const nextEntry = currentChunk ? `\n\n${line}` : line;
    if ((currentChunk + nextEntry).length > 1800) {
      if (currentChunk) {
        chunks.push(currentChunk);
      }
      currentChunk = line;
      continue;
    }

    currentChunk += nextEntry;
  }

  if (currentChunk) {
    chunks.push(currentChunk);
  }

  return chunks.length > 0 ? chunks : [title];
}

function resolveBotEmoji(mainController, botId, key, fallback, options = {}) {
  return mainController?.emojiService?.get?.(botId, key, fallback, options) || fallback;
}

function resolveSubscriptionEmoji(
  mainController,
  subscription,
  key,
  fallback,
  options = {},
) {
  return (
    mainController?.emojiService?.getForSubscription?.(
      subscription,
      key,
      fallback,
      options,
    ) || fallback
  );
}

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

  if (interaction.isStringSelectMenu() && customId === "dashboard_select_sub") {
    const subId = interaction.values[0];
    await showSubscriptionView(interaction, mainController, subId);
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
    if (customId.startsWith("dash_add_bot_")) {
      const subId = customId.replace("dash_add_bot_", "");
      await handleAddBotToSubscription(interaction, mainController, subId);
    }
    if (customId.startsWith("dash_remove_bot_")) {
      const botId = customId.replace("dash_remove_bot_", "");
      await handleRemoveBotFromSubscription(interaction, mainController, botId);
    }
    if (customId.startsWith("dash_profile_edit_")) {
      const botId = customId.replace("dash_profile_edit_", "");
      await showEditModal(interaction, mainController, botId);
    }
    if (customId.startsWith("dash_settings_edit_")) {
      const botId = customId.replace("dash_settings_edit_", "");
      await showSettingsModal(interaction, mainController, botId);
    }
    if (customId.startsWith("dash_token_edit_")) {
      const botId = customId.replace("dash_token_edit_", "");
      await showTokenModal(interaction, mainController, botId);
    }
    if (customId.startsWith("dash_copy_invite_")) {
      const botId = customId.replace("dash_copy_invite_", "");
      await handleCopyBotInvite(interaction, mainController, botId);
    }
    if (customId.startsWith("dash_copy_sub_invites_")) {
      const subId = customId.replace("dash_copy_sub_invites_", "");
      await handleCopySubscriptionInvites(interaction, mainController, subId);
    }
    if (customId.startsWith("confirm_migrate_")) {
      const actor =
        await mainController.authorizationService.requireSystemCapability(
          interaction,
          CAPABILITIES.SYSTEM_TOKEN_MANAGE,
          "❌ Only system owners can migrate bot identities.",
        );
      if (!actor) {
        return;
      }

      const parts = customId.split("_");
      // Format: confirm_migrate_oldId_newId_base64Token
      const oldId = parts[2];
      const newId = parts[3];
      const token = Buffer.from(parts[4], "base64").toString();

      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      try {
        await mainController.tokenManager.migrateBotData(oldId, newId, token);

        const migrateSuccess = new ContainerBuilder()
          .setAccentColor(Colors.Green)
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent("## ✅ Migration Successful!"),
            new TextDisplayBuilder().setContent(
              `Data moved from \`${oldId}\` to \`${newId}\`.`,
            ),
          );

        await interaction.editReply({
          components: [migrateSuccess],
          flags: MessageFlags.IsComponentsV2,
        });
      } catch (error) {
        await interaction.editReply(`❌ Migration Failed: ${error.message}`);
      }
    }
    if (customId === "dash_refresh") {
      // Just re-render
      await interaction.deferUpdate();
    }
    if (customId.startsWith("dash_freeze_sub_")) {
      const subId = customId.replace("dash_freeze_sub_", "");
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      try {
        await mainController.subscriptionManager.freezeSubscription(subId);
        await interaction.editReply(
          `${resolveBotEmoji(mainController, subId, "dashboard.freeze", "🧊")} Subscription has been frozen. Bots have been stopped and time is paused.`,
        );
      } catch (e) {
        await interaction.editReply(`❌ ${e.message}`);
      }
    }
    if (customId.startsWith("dash_unfreeze_sub_")) {
      const subId = customId.replace("dash_unfreeze_sub_", "");
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      try {
        await mainController.subscriptionManager.unfreezeSubscription(subId);
        await interaction.editReply(
          `${resolveBotEmoji(mainController, subId, "dashboard.unfreeze", "🔓")} Subscription has been unfrozen. Time has resumed and bots are restarting.`,
        );
      } catch (e) {
        await interaction.editReply(`❌ ${e.message}`);
      }
    }
    if (customId.startsWith("dash_renew_hint_")) {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      await interaction.editReply(
        `${resolveBotEmoji(mainController, customId.replace("dash_renew_hint_", ""), "dashboard.renew", "🎫")} **Renew with a license code:** Use \`/redeem\` with your code, then choose **Extend Subscription** and select this subscription.`,
      );
    }
    if (customId === "dash_view_subs") {
      await interaction.deferUpdate();
      const userId = interaction.user.id;
      const subscriptions =
        await mainController.subscriptionManager.getUserSubscriptions(userId);
      const rawSubOptions = subscriptions.map((sub) => {
        const botCount = (sub.bots || []).length || (sub.botId ? 1 : 0);
        const maxBots = sub.max_bots ?? sub.maxBots ?? 1;
        const frozen =
          (sub.status || "").toLowerCase() === "suspended" &&
          (sub.freeze_started_at || sub.freezeStartedAt);
        return {
          label: truncate(sub.id, 100),
          description: `Bots: ${botCount}/${maxBots} | ${frozen ? "Frozen" : sub.status} | Exp: ${new Date(sub.end_date || sub.endDate).toLocaleDateString()}`,
          value: sub.id,
          emoji: frozen
            ? resolveSubscriptionEmoji(
                mainController,
                sub,
                "dashboard.freeze",
                "🧊",
                { asComponent: true },
              )
            : resolveSubscriptionEmoji(
                mainController,
                sub,
                "dashboard.view_subscriptions",
                "📋",
                { asComponent: true },
              ),
        };
      });
      const subOptions = clampSelectOptions(rawSubOptions);
      if (subOptions.length === 0) {
        return interaction.editReply({
          content: "❌ No subscriptions are available to display right now.",
          components: [],
        });
      }
      const container = new ContainerBuilder()
        .setAccentColor(Colors.Blurple)
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            `## ${resolveSubscriptionEmoji(
              mainController,
              subscriptions[0] || null,
              "dashboard.view_subscriptions",
              "📋",
            )} Subscriptions`,
          ),
          new TextDisplayBuilder().setContent(
            `${rawSubOptions.length > subOptions.length ? `Showing the first ${subOptions.length} subscriptions. ` : ""}Select a subscription to view details and freeze/unfreeze/renew.`,
          ),
        )
        .addSeparatorComponents(new SeparatorBuilder())
        .addActionRowComponents(
          new ActionRowBuilder().addComponents(
            new StringSelectMenuBuilder()
              .setCustomId("dashboard_select_sub")
              .setPlaceholder("Select a subscription")
              .addOptions(subOptions),
          ),
        );
      await interaction.editReply({
        components: [container],
        flags: MessageFlags.IsComponentsV2,
      });
    }
  }

  // === MODAL SUBMIT ===
  if (interaction.isModalSubmit()) {
    if (customId.startsWith("modal_edit_bot_")) {
      const botId = customId.replace("modal_edit_bot_", "");
      await handleEditSubmit(interaction, mainController, botId);
    }
    if (customId.startsWith("modal_edit_settings_bot_")) {
      const botId = customId.replace("modal_edit_settings_bot_", "");
      await handleEditSettingsSubmit(interaction, mainController, botId);
    }
    if (customId.startsWith("modal_edit_token_bot_")) {
      const botId = customId.replace("modal_edit_token_bot_", "");
      await handleUpdateTokenSubmit(interaction, mainController, botId);
    }
  }
}

async function showSubscriptionView(interaction, mainController, subId) {
  await interaction.deferUpdate();

  const sub = await mainController.subscriptionManager.getSubscription(subId);
  if (!sub) {
    return interaction.editReply({
      content: "❌ Subscription not found!",
      components: [],
    });
  }

  const botCount = (sub.bots || []).length || (sub.botId ? 1 : 0);
  const maxBots = sub.max_bots ?? sub.maxBots ?? 1;
  const frozen =
    (sub.status || "").toLowerCase() === "suspended" &&
    (sub.freeze_started_at || sub.freezeStartedAt);
  const actor =
    await mainController.authorizationService.resolveInteractionActor(
      interaction,
      { subscriptionId: sub.id },
    );
  const canManageSubscription =
    mainController.authorizationService.hasCapability(
      actor,
      CAPABILITIES.SUBSCRIPTION_MANAGE,
    );
  const invites = canManageSubscription
    ? await mainController.inviteService.getSubscriptionInvites(sub.id)
    : [];

  const container = new ContainerBuilder()
    .setAccentColor(Colors.Blurple)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `## ${resolveSubscriptionEmoji(
          mainController,
          sub,
          "common.subscription",
          "📦",
        )} Subscription: \`${sub.id}\``,
      ),
      new TextDisplayBuilder().setContent(
        `**Status:** ${(sub.status || "").toUpperCase()}\n` +
          `**Expires:** <t:${Math.floor(new Date(sub.end_date || sub.endDate).getTime() / 1000)}:R>\n` +
          `**Bots:** ${botCount} / ${maxBots}\n` +
          `**Freeze:** ${frozen ? `${resolveSubscriptionEmoji(mainController, sub, "dashboard.freeze", "🧊")} Frozen` : "Active"}\n` +
          `**Server:** \`${sub.server_id || sub.serverId}\``,
      ),
    )
    .addSeparatorComponents(new SeparatorBuilder());

  if (canManageSubscription) {
    const row = new ActionRowBuilder();
    if (frozen) {
      row.addComponents(
        new ButtonBuilder()
          .setCustomId(`dash_unfreeze_sub_${sub.id}`)
          .setLabel("Unfreeze Subscription")
          .setStyle(ButtonStyle.Success)
          .setEmoji(
            resolveSubscriptionEmoji(
              mainController,
              sub,
              "dashboard.unfreeze",
              "🔓",
              { asComponent: true },
            ),
          ),
      );
    } else {
      row.addComponents(
        new ButtonBuilder()
          .setCustomId(`dash_freeze_sub_${sub.id}`)
          .setLabel("Freeze Subscription")
          .setStyle(ButtonStyle.Secondary)
          .setEmoji(
            resolveSubscriptionEmoji(
              mainController,
              sub,
              "dashboard.freeze",
              "🧊",
              { asComponent: true },
            ),
          ),
      );
    }
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(`dash_renew_hint_${sub.id}`)
        .setLabel("Renew via Code")
        .setStyle(ButtonStyle.Secondary)
        .setEmoji(
          resolveSubscriptionEmoji(
            mainController,
            sub,
            "dashboard.renew",
            "🎫",
            { asComponent: true },
          ),
        ),
    );
    if (invites.length > 0) {
      row.addComponents(
        new ButtonBuilder()
          .setCustomId(`dash_copy_sub_invites_${sub.id}`)
          .setLabel("Copy All Invite URLs")
          .setStyle(ButtonStyle.Primary)
          .setEmoji(
            resolveSubscriptionEmoji(
              mainController,
              sub,
              "dashboard.copy_invite",
              "🔗",
              { asComponent: true },
            ),
          ),
      );
    }
    container.addActionRowComponents(row);

    if (botCount < maxBots) {
      container.addActionRowComponents(
        new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId(`dash_add_bot_${sub.id}`)
            .setLabel("Add Bot")
            .setStyle(ButtonStyle.Success)
            .setEmoji(
              resolveSubscriptionEmoji(
                mainController,
                sub,
                "dashboard.add_bot",
                "➕",
                { asComponent: true },
              ),
            ),
        ),
      );
    }
  }

  for (const inviteRow of buildInviteButtonRows(invites)) {
    container.addActionRowComponents(inviteRow);
  }

  await interaction.editReply({
    components: [container],
    flags: MessageFlags.IsComponentsV2,
  });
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

  const profile =
    (await mainController.botProfileManager.getBotProfile(botId)) || {};
  const botCount = (sub.bots || []).length || (sub.botId ? 1 : 0);
  const maxBots = sub.max_bots ?? sub.maxBots ?? 1;

  const container = new ContainerBuilder()
    .setAccentColor(Colors.Green)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `## ${resolveBotEmoji(
          mainController,
          botId,
          "common.bot",
          "🤖",
        )} Control Panel: ${profile.name || "Music Bot"}`,
      ),
    )
    .addSeparatorComponents(new SeparatorBuilder());
  if (profile.avatarUrl) {
    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            `
**ID:** \`${botId}\`
**Status:** ${sub.status.toUpperCase()}
**Expires:** <t:${Math.floor(new Date(sub.end_date || sub.endDate).getTime() / 1000)}:R>
**Server:** \`${sub.server_id || sub.serverId}\`

Use the buttons below to control this bot.
        `,
          ),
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
**Expires:** <t:${Math.floor(new Date(sub.end_date || sub.endDate).getTime() / 1000)}:R>
**Server:** \`${sub.server_id || sub.serverId}\`

Use the buttons below to control this bot.
        `),
    );
  }
  container.addSeparatorComponents(new SeparatorBuilder());

  container.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`dash_start_${botId}`)
        .setLabel("Start")
        .setStyle(ButtonStyle.Success)
        .setEmoji(
          resolveBotEmoji(
            mainController,
            botId,
            "dashboard.start",
            "▶️",
            { asComponent: true },
          ),
        ),
      new ButtonBuilder()
        .setCustomId(`dash_stop_${botId}`)
        .setLabel("Stop")
        .setStyle(ButtonStyle.Danger)
        .setEmoji(
          resolveBotEmoji(
            mainController,
            botId,
            "dashboard.stop",
            "⏹️",
            { asComponent: true },
          ),
        ),
      new ButtonBuilder()
        .setCustomId(`dash_restart_${botId}`)
        .setLabel("Restart")
        .setStyle(ButtonStyle.Primary)
        .setEmoji(
          resolveBotEmoji(
            mainController,
            botId,
            "dashboard.restart",
            "🔄",
            { asComponent: true },
          ),
        ),
    ),
  );

  const actor =
    await mainController.authorizationService.resolveInteractionActor(
      interaction,
      { subscriptionId: sub.id },
    );
  const invite = mainController.authorizationService.hasCapability(
    actor,
    CAPABILITIES.SUBSCRIPTION_BOT_OPERATE,
  )
    ? await mainController.inviteService.getBotInvite(botId)
    : null;
  const isSystemOwner = mainController.authorizationService.hasCapability(
    actor,
    CAPABILITIES.SYSTEM_TOKEN_MANAGE,
  );

  const actionRow2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`dash_profile_edit_${botId}`)
      .setLabel("Edit Profile")
      .setStyle(ButtonStyle.Secondary)
      .setEmoji(
        resolveBotEmoji(
          mainController,
          botId,
          "dashboard.profile",
          "✏️",
          { asComponent: true },
        ),
      ),
    new ButtonBuilder()
      .setCustomId(`dash_settings_edit_${botId}`)
      .setLabel("Edit Settings")
      .setStyle(ButtonStyle.Secondary)
      .setEmoji(
        resolveBotEmoji(
          mainController,
          botId,
          "dashboard.settings",
          "⚙️",
          { asComponent: true },
        ),
      ),
  );

  if (invite) {
    actionRow2.addComponents(
      new ButtonBuilder()
        .setStyle(ButtonStyle.Link)
        .setLabel("Open Invite")
        .setURL(invite.inviteUrl)
        .setEmoji(
          resolveBotEmoji(
            mainController,
            botId,
            "dashboard.invite",
            "🌐",
            { asComponent: true },
          ),
        ),
      new ButtonBuilder()
        .setCustomId(`dash_copy_invite_${botId}`)
        .setLabel("Copy Invite URL")
        .setStyle(ButtonStyle.Primary)
        .setEmoji(
          resolveBotEmoji(
            mainController,
            botId,
            "dashboard.copy_invite",
            "🔗",
            { asComponent: true },
          ),
        ),
    );
  }

  if (isSystemOwner) {
    actionRow2.addComponents(
      new ButtonBuilder()
        .setCustomId(`dash_token_edit_${botId}`)
        .setLabel("Update Token (Admin)")
        .setStyle(ButtonStyle.Danger)
        .setEmoji(
          resolveBotEmoji(
            mainController,
            botId,
            "common.token",
            "🔑",
            { asComponent: true },
          ),
        ),
    );
  }

  const isFrozen =
    (sub.status || "").toLowerCase() === "suspended" &&
    (sub.freeze_started_at || sub.freezeStartedAt);
  const canFreezeUnfreeze = mainController.authorizationService.hasCapability(
    actor,
    CAPABILITIES.SUBSCRIPTION_MANAGE,
  );

  const actionRow3 = new ActionRowBuilder();
  if (canFreezeUnfreeze) {
    if (isFrozen) {
      actionRow3.addComponents(
        new ButtonBuilder()
          .setCustomId(`dash_unfreeze_sub_${sub.id}`)
          .setLabel("Unfreeze Subscription")
          .setStyle(ButtonStyle.Success)
          .setEmoji(
            resolveSubscriptionEmoji(
              mainController,
              sub,
              "dashboard.unfreeze",
              "🔓",
              { asComponent: true },
            ),
          ),
      );
    } else {
      actionRow3.addComponents(
        new ButtonBuilder()
          .setCustomId(`dash_freeze_sub_${sub.id}`)
          .setLabel("Freeze Subscription")
          .setStyle(ButtonStyle.Secondary)
          .setEmoji(
            resolveSubscriptionEmoji(
              mainController,
              sub,
              "dashboard.freeze",
              "🧊",
              { asComponent: true },
            ),
          ),
      );
    }
    actionRow3.addComponents(
      new ButtonBuilder()
        .setCustomId(`dash_renew_hint_${sub.id}`)
        .setLabel("Renew via Code")
        .setStyle(ButtonStyle.Secondary)
        .setEmoji(
          resolveSubscriptionEmoji(
            mainController,
            sub,
            "dashboard.renew",
            "🎫",
            { asComponent: true },
          ),
        ),
    );
  }
  if (actionRow3.components.length > 0) {
    container.addActionRowComponents(actionRow3);
  }

  if (canFreezeUnfreeze && (botCount < maxBots || botCount > 1)) {
    const scalingRow = new ActionRowBuilder();
    if (botCount < maxBots) {
      scalingRow.addComponents(
        new ButtonBuilder()
          .setCustomId(`dash_add_bot_${sub.id}`)
          .setLabel("Add Bot")
          .setStyle(ButtonStyle.Success)
          .setEmoji(
            resolveSubscriptionEmoji(
              mainController,
              sub,
              "dashboard.add_bot",
              "➕",
              { asComponent: true },
            ),
          ),
      );
    }
    if (botCount > 1) {
      scalingRow.addComponents(
        new ButtonBuilder()
          .setCustomId(`dash_remove_bot_${botId}`)
          .setLabel("Remove This Bot")
          .setStyle(ButtonStyle.Danger)
          .setEmoji(
            resolveBotEmoji(
              mainController,
              botId,
              "dashboard.remove_bot",
              "🗑️",
              { asComponent: true },
            ),
          ),
      );
    }
    container.addActionRowComponents(scalingRow);
  }

  container.addActionRowComponents(actionRow2);

  await interaction.editReply({
    components: [container],
    flags: MessageFlags.IsComponentsV2,
  });
}

async function handleCopyBotInvite(interaction, mainController, botId) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    const sub = await mainController.subscriptionManager.getSubscription(botId);
    if (!sub) {
      throw new Error("Subscription not found");
    }

    const actor =
      await mainController.authorizationService.requireSubscriptionCapability(
        interaction,
        CAPABILITIES.SUBSCRIPTION_BOT_OPERATE,
        {
          subscriptionId: sub.id,
          denyMessage:
            "❌ You do not have permission to retrieve this bot invite.",
        },
      );
    if (!actor) {
      return;
    }

    const invite = await mainController.inviteService.getBotInvite(botId);
    const chunks = buildInviteTextChunks(`Invite URL for ${invite.botName}`, [
      invite,
    ]);

    await interaction.editReply({ content: chunks[0], components: [] });
    for (const chunk of chunks.slice(1)) {
      await interaction.followUp({
        content: chunk,
        flags: MessageFlags.Ephemeral,
      });
    }
  } catch (error) {
    await interaction.editReply(`❌ Error: ${error.message}`);
  }
}

async function handleCopySubscriptionInvites(
  interaction,
  mainController,
  subId,
) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    const actor =
      await mainController.authorizationService.requireSubscriptionCapability(
        interaction,
        CAPABILITIES.SUBSCRIPTION_MANAGE,
        {
          subscriptionId: subId,
          denyMessage:
            "❌ You do not have permission to retrieve subscription invites.",
        },
      );
    if (!actor) {
      return;
    }

    const invites =
      await mainController.inviteService.getSubscriptionInvites(subId);
    if (invites.length === 0) {
      await interaction.editReply(
        "❌ This subscription does not have any bots yet.",
      );
      return;
    }

    const chunks = buildInviteTextChunks(
      `Invite URLs for subscription ${subId}`,
      invites,
    );

    await interaction.editReply({ content: chunks[0], components: [] });
    for (const chunk of chunks.slice(1)) {
      await interaction.followUp({
        content: chunk,
        flags: MessageFlags.Ephemeral,
      });
    }
  } catch (error) {
    await interaction.editReply(`❌ Error: ${error.message}`);
  }
}

async function handleBotAction(interaction, mainController, botId, action) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    const sub = await mainController.subscriptionManager.getSubscription(botId);
    if (!sub) throw new Error("Subscription not found");

    const actor =
      await mainController.authorizationService.requireSubscriptionCapability(
        interaction,
        CAPABILITIES.SUBSCRIPTION_BOT_OPERATE,
        {
          subscriptionId: sub.id,
          denyMessage: "❌ You do not have permission to operate this bot.",
        },
      );
    if (!actor) {
      return;
    }

    const serverId = sub.server_id || sub.serverId;
    const startContext = {
      actorUserId: interaction.user.id,
      source: action === "RESTART" ? "dashboard_restart" : "dashboard_start",
      serverId,
    };

    if (action === "START") {
      await mainController.subControllerManager.startBotInServer(
        botId,
        serverId,
        sub,
        startContext,
      );
      await mainController.auditManager.log({
        category: "start_working",
        action: "Bot Started",
        userId: interaction.user.id,
        botId: botId,
        serverId,
      });
      await sendActionDone(
        interaction,
        "Bot Start Sent",
        "The start command has been successfully dispatched.",
      );
    } else if (action === "STOP") {
      await mainController.subControllerManager.stopBotInServer(botId);
      await mainController.auditManager.log({
        category: "start_working",
        action: "Bot Stopped",
        userId: interaction.user.id,
        botId: botId,
      });
      await sendActionDone(
        interaction,
        "Bot Stop Sent",
        "The stop command has been successfully dispatched.",
      );
    } else if (action === "RESTART") {
      await mainController.subscriptionService.ensureStartable(
        botId,
        startContext,
      );
      await mainController.subControllerManager.stopBotInServer(botId);
      // Short delay for stop
      await new Promise((r) => setTimeout(r, 1000));
      await mainController.subControllerManager.startBotInServer(
        botId,
        serverId,
        sub,
        { ...startContext, skipGuard: true },
      );
      await mainController.auditManager.log({
        category: "start_working",
        action: "Bot Restarted",
        userId: interaction.user.id,
        botId: botId,
        serverId,
      });
      await sendActionDone(
        interaction,
        "Bot Restart Sent",
        "The restart command (Stop -> Start) has been dispatched.",
      );
    }
  } catch (error) {
    await interaction.editReply(`❌ Error: ${error.message}`);
  }
}

async function handleAddBotToSubscription(interaction, mainController, subId) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    const sub = await mainController.subscriptionManager.getSubscription(subId);
    if (!sub) throw new Error("Subscription not found");

    const actor =
      await mainController.authorizationService.requireSubscriptionCapability(
        interaction,
        CAPABILITIES.SUBSCRIPTION_MANAGE,
        {
          subscriptionId: sub.id,
          denyMessage:
            "❌ You do not have permission to manage this subscription.",
        },
      );
    if (!actor) {
      return;
    }

    const assignedBots =
      await mainController.subscriptionBotService.provisionBots({
        subscriptionId: sub.id,
        quantity: 1,
        actorUserId: interaction.user.id,
        ownerId: sub.owner_id || sub.ownerId,
        serverId: sub.server_id || sub.serverId,
        auditAction: "Bot Added to Subscription",
        source: "dashboard_add_bot",
      });

    await sendActionDone(
      interaction,
      "Bot Added",
      `Provisioned bot \`${assignedBots[0]}\` into subscription \`${sub.id}\`.`,
    );
  } catch (error) {
    await interaction.editReply(`❌ Error: ${error.message}`);
  }
}

async function handleRemoveBotFromSubscription(
  interaction,
  mainController,
  botId,
) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    const sub = await mainController.subscriptionManager.getSubscription(botId);
    if (!sub) throw new Error("Subscription not found");

    const actor =
      await mainController.authorizationService.requireSubscriptionCapability(
        interaction,
        CAPABILITIES.SUBSCRIPTION_MANAGE,
        {
          subscriptionId: sub.id,
          denyMessage:
            "❌ You do not have permission to manage this subscription.",
        },
      );
    if (!actor) {
      return;
    }

    const botCount = (sub.bots || []).length || (sub.botId ? 1 : 0);
    if (botCount <= 1) {
      throw new Error("You cannot remove the last bot from a subscription.");
    }

    await mainController.subscriptionBotService.deprovisionBots({
      subscriptionId: sub.id,
      botIds: [botId],
      actorUserId: interaction.user.id,
      serverId: sub.server_id || sub.serverId,
      auditAction: "Bot Removed from Subscription",
    });

    await sendActionDone(
      interaction,
      "Bot Removed",
      `Removed bot \`${botId}\` from subscription \`${sub.id}\`.`,
    );
  } catch (error) {
    await interaction.editReply(`❌ Error: ${error.message}`);
  }
}

async function showEditModal(interaction, mainController, botId) {
  // NOTE: We cannot deferReply if we want to show a Modal

  try {
    const profile =
      (await mainController.botProfileManager.getBotProfile(botId)) || {};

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

async function showSettingsModal(interaction, mainController, botId) {
  // NOTE: We cannot deferReply if we want to show a Modal

  try {
    const profile =
      (await mainController.botProfileManager.getBotProfile(botId)) || {};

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
          .setEmoji(
            resolveBotEmoji(
              mainController,
              botId,
              "common.warning",
              "⚠️",
              { asComponent: true },
            ),
          ),
      );
    }
    const sub = await mainController.subscriptionManager.getSubscription(botId);
    if (!sub) throw new Error("Subscription not found");

    // ----------------------------------------

    const modal = new ModalBuilder()
      .setCustomId(`modal_edit_settings_bot_${botId}`)
      .setTitle("Edit Bot Settings");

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
    modal.addLabelComponents(
      new LabelBuilder()
        .setLabel("Bot Prefix")
        .setDescription("Leave it as it is if you don't want to change it.")
        .setTextInputComponent(
          new TextInputBuilder()
            .setCustomId("prefix")
            .setStyle(TextInputStyle.Short)
            .setValue(sub.prefix || "")
            .setRequired(false),
        ),
    );

    await interaction.showModal(modal);
  } catch (error) {
    console.error("Error showing edit settings modal:", error);
    // Since we can't show modal anymore if it failed, try to reply nicely
    if (!interaction.replied) {
      await interaction.reply({
        content: `❌ Error opening settings modal: ${error.message}`,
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
  const profile =
    (await mainController.botProfileManager.getBotProfile(botId)) || {};

  try {
    const sub = await mainController.subscriptionManager.getSubscription(botId);
    if (!sub) throw new Error("Subscription not found");
    const actor =
      await mainController.authorizationService.requireSubscriptionCapability(
        interaction,
        CAPABILITIES.SUBSCRIPTION_PROFILE_MANAGE,
        {
          subscriptionId: sub.id,
          denyMessage:
            "❌ You do not have permission to edit this bot profile.",
        },
      );
    if (!actor) {
      return;
    }

    const name = interaction.fields.getTextInputValue("name");
    const avatarUrl = interaction.fields.getTextInputValue("avatarUrl");
    const activity = interaction.fields.getTextInputValue("activity");

    const profilePatch = {};

    if (name && name !== profile.name) {
      profilePatch.name = name;
    }

    if (avatarUrl && avatarUrl !== profile.avatarUrl) {
      profilePatch.avatarUrl = avatarUrl;
    }

    if (activity && activity !== profile.activity) {
      profilePatch.activity = activity;
    }

    if (Object.keys(profilePatch).length > 0) {
      await mainController.profileService.patchProfile(botId, profilePatch);
    }

    await mainController.auditManager.log({
      category: "profiles",
      action: "Profile Updated",
      userId: interaction.user.id,
      botId: botId,
      details: {
        name,
        activity,
        hasAvatarChange: avatarUrl !== profile.avatarUrl,
      },
    });

    await sendActionDone(
      interaction,
      "Profile Updated",
      "Your bot profile changes will reflect shortly.",
    );
  } catch (error) {
    await interaction.editReply(`❌ Error updating profile: ${error.message}`);
  }
}

async function handleEditSettingsSubmit(interaction, mainController, botId) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const profile =
    (await mainController.botProfileManager.getBotProfile(botId)) || {};
  const prefix = interaction.fields.getTextInputValue("prefix");

  try {
    const sub = await mainController.subscriptionManager.getSubscription(botId);
    if (!sub) throw new Error("Subscription not found");
    const actor =
      await mainController.authorizationService.requireSubscriptionCapability(
        interaction,
        CAPABILITIES.SUBSCRIPTION_PROFILE_MANAGE,
        {
          subscriptionId: sub.id,
          denyMessage:
            "❌ You do not have permission to edit these bot settings.",
        },
      );
    if (!actor) {
      return;
    }

    let permChannelId = null;
    try {
      const field = interaction.fields.fields.get("permChannelId");
      if (field && field.values && field.values.length > 0) {
        permChannelId = field.values[0];
      }
    } catch (e) {
      // Fallback or ignore
    }
    if (
      permChannelId &&
      permChannelId !== "none" &&
      permChannelId !== profile.permChannelId
    ) {
      await mainController.profileService.patchProfile(botId, {
        permChannelId,
      });
    }

    // Prefix is at Subscription Level
    if ((prefix && prefix !== sub.prefix) || prefix === "") {
      await mainController.subscriptionManager.updateSubscriptionPrefix(
        sub.id,
        prefix,
      );
    }

    await mainController.auditManager.log({
      category: "low",
      action: "Settings Updated",
      userId: interaction.user.id,
      botId: botId,
      details: { prefix, permChannelId },
    });

    await sendActionDone(
      interaction,
      "Settings Updated",
      "Your bot settings changes will reflect shortly.",
    );
  } catch (error) {
    await interaction.editReply(`❌ Error updating settings: ${error.message}`);
  }
}

async function showTokenModal(interaction, mainController, botId) {
  try {
    const modal = new ModalBuilder()
      .setCustomId(`modal_edit_token_bot_${botId}`)
      .setTitle("Update Bot Token & Identity");

    modal.addLabelComponents(
      new LabelBuilder()
        .setLabel("Bot Client ID")
        .setDescription(
          "The Client ID of the bot. Change this only if you are switching to a new bot application.",
        )
        .setTextInputComponent(
          new TextInputBuilder()
            .setCustomId("newBotId")
            .setStyle(TextInputStyle.Short)
            .setValue(botId)
            .setRequired(true)
            .setMinLength(15)
            .setMaxLength(25),
        ),
    );

    modal.addLabelComponents(
      new LabelBuilder()
        .setLabel("New Bot Token")
        .setDescription("Paste the token for the bot application here.")
        .setTextInputComponent(
          new TextInputBuilder()
            .setCustomId("token")
            .setStyle(TextInputStyle.Short)
            .setPlaceholder("Token...")
            .setRequired(true),
        ),
    );

    await interaction.showModal(modal);
  } catch (error) {
    console.error("Error showing token modal:", error);
    if (!interaction.replied) {
      await interaction.reply({
        content: `❌ Error opening token modal: ${error.message}`,
        flags: MessageFlags.Ephemeral,
      });
    }
  }
}

async function handleUpdateTokenSubmit(interaction, mainController, botId) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    const sub = await mainController.subscriptionManager.getSubscription(botId);
    if (!sub) throw new Error("Subscription not found");
    const actor =
      await mainController.authorizationService.requireSystemCapability(
        interaction,
        CAPABILITIES.SYSTEM_TOKEN_MANAGE,
        "❌ Only system owners can replace bot tokens.",
      );
    if (!actor) {
      return;
    }

    const token = interaction.fields.getTextInputValue("token");
    const newBotId = interaction.fields.getTextInputValue("newBotId");

    if (!token) throw new Error("Token cannot be empty.");
    if (!newBotId) throw new Error("Client ID cannot be empty.");

    // SAFETY CHECK: Does this token belong to another bot already?
    const existingBotId =
      await mainController.tokenManager.getTokenByValue(token);

    if (existingBotId && existingBotId !== newBotId) {
      const existingSub =
        await mainController.subscriptionManager.getSubscription(existingBotId);
      const isActive = existingSub && existingSub.status === "active";

      const confirmContainer = new ContainerBuilder()
        .setAccentColor(Colors.Orange)
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent("## ⚠️ Token Migration Warning"),
          new TextDisplayBuilder().setContent(
            `This token is already in use by another bot ID: \`${existingBotId}\`.
${isActive ? "**Warning:** That bot has an active subscription." : "That bot's subscription has expired."}

Do you want to **Transfer** the subscription and data from \`${existingBotId}\` to your new ID \`${newBotId}\`? 
This will move all remaining time and settings to the new profile.`,
          ),
        )
        .addSeparatorComponents(new SeparatorBuilder())
        .addActionRowComponents(
          new ActionRowBuilder().addComponents(
            new ButtonBuilder()
              .setCustomId(
                `confirm_migrate_${existingBotId}_${newBotId}_${Buffer.from(token).toString("base64")}`,
              )
              .setLabel("Confirm & Transfer Data")
              .setStyle(ButtonStyle.Danger),
            new ButtonBuilder()
              .setCustomId("dash_refresh")
              .setLabel("Cancel")
              .setStyle(ButtonStyle.Secondary),
          ),
        );

      return interaction.editReply({
        components: [confirmContainer],
        flags: MessageFlags.IsComponentsV2,
      });
    }

    // Normal Update (Same ID or New Token)
    if (botId !== newBotId) {
      // Identity changed, migrate data internally
      await mainController.tokenManager.migrateBotData(botId, newBotId, token);
      await mainController.auditManager.log({
        category: "tokens",
        action: "Bot Identity Migrated (Manual Edit)",
        userId: interaction.user.id,
        botId: newBotId,
        details: { oldId: botId, newId: newBotId },
      });
    } else {
      // Just token changed
      await mainController.tokenManager.setToken(botId, token);
      await mainController.auditManager.log({
        category: "tokens",
        action: "Bot Token Updated (Manual Edit)",
        userId: interaction.user.id,
        botId: botId,
      });
    }

    await sendActionDone(
      interaction,
      "Identity Updated",
      `Bot ID: \`${newBotId}\`\n\nPlease restart the bot from the dashboard for changes to take effect.`,
    );
  } catch (error) {
    await interaction.editReply(`❌ Error updating token: ${error.message}`);
  }
}

async function sendActionDone(interaction, title, description) {
  const container = new ContainerBuilder()
    .setAccentColor(Colors.Green)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`## ✅ ${title}`),
      new TextDisplayBuilder().setContent(description),
    );

  await interaction.editReply({
    components: [container],
    flags: MessageFlags.IsComponentsV2,
  });
}
