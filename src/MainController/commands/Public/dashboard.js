import {
  SlashCommandBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  ContainerBuilder,
  Colors,
  TextDisplayBuilder,
  SeparatorBuilder,
} from "discord.js";

export const data = new SlashCommandBuilder()
  .setName("dashboard")
  .setDescription("Manage your music bots");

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

export async function run({ interaction, client }) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const mainController = client.mainController;
  const userId = interaction.user.id;

  try {
    const subscriptions =
      await mainController.subscriptionManager.getUserSubscriptions(userId);

    if (subscriptions.length === 0) {
      return interaction.editReply({
        content: "You do not have any music bots. Use `/redeem` to create one!",
      });
    }

    const options = [];
    const primarySubscription = subscriptions[0] || null;
    for (const sub of subscriptions) {
      const bots = sub.bots || (sub.botId ? [{ botId: sub.botId }] : []);

      for (const bot of bots) {
        const botId = bot.bot_id || bot.botId;
        if (!botId) continue;

        const profile =
          await mainController.botProfileManager.getBotProfile(botId);
        const name = profile?.name || `Bot ${botId.slice(-4)}`;

        options.push({
          label: name,
          description: `ID: ${botId} | Expires: ${new Date(
            sub.end_date || sub.endDate,
          ).toLocaleDateString()}`,
          value: botId,
          emoji: resolveBotEmoji(
            mainController,
            botId,
            "common.bot",
            "🎵",
            { asComponent: true },
          ),
        });
      }
    }

    const totalBots = options.length;
    const selectOptions = clampSelectOptions(options);
    const hasSelectableBots = selectOptions.length > 0;
    const isTruncated = totalBots > selectOptions.length;
    const container = new ContainerBuilder()
      .setAccentColor(Colors.Green)
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `## ${resolveSubscriptionEmoji(
            mainController,
            primarySubscription,
            "common.bot",
            "🤖",
          )} Music Bot Dashboard`,
        ),
        new TextDisplayBuilder().setContent(
          hasSelectableBots
            ? `You have **${totalBots}** active bots.${isTruncated ? ` Showing the first **${selectOptions.length}** here.` : ""} Select one below to manage, or view by subscription.`
            : "You do not have any individually addressable bot entries yet. View your subscriptions below to manage them.",
        ),
      );

    const viewSubsButton = new ButtonBuilder()
      .setCustomId("dash_view_subs")
      .setLabel("View by subscription")
      .setStyle(ButtonStyle.Secondary)
      .setEmoji(
        resolveSubscriptionEmoji(
          mainController,
          primarySubscription,
          "dashboard.view_subscriptions",
          "📋",
          { asComponent: true },
        ),
      );

    container
      .addSeparatorComponents(new SeparatorBuilder())
      .addActionRowComponents(
        new ActionRowBuilder().addComponents(viewSubsButton),
      );

    if (hasSelectableBots) {
      const select = new StringSelectMenuBuilder()
        .setCustomId("dashboard_select_bot")
        .setPlaceholder("Select a bot to manage")
        .addOptions(selectOptions);

      container.addActionRowComponents(
        new ActionRowBuilder().addComponents(select),
      );
    }

    await interaction.editReply({
      components: [container],
      flags: MessageFlags.IsComponentsV2,
    });
  } catch (error) {
    console.error(error);
    await interaction.editReply(
      "❌ An error occurred interacting with the dashboard.",
    );
  }
}
