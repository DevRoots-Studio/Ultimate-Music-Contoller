import {
  MessageFlags,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  SectionBuilder,
  ThumbnailBuilder,
  ButtonBuilder,
  ButtonStyle,
  ActionRowBuilder,
} from "discord.js";
import { Stock, Subscriptions } from "../../../Database/index.js";

async function getTokenData(token) {
  try {
    const res = await fetch("https://discord.com/api/v10/users/@me", {
      headers: { Authorization: `Bot ${token}` },
    });
    if (res.status !== 200) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * @param {import('commandkit').SlashCommandProps} param0
 */
export default async ({ interaction }) => {
  const input = interaction.options.getString("token");
  if (!input) {
    return interaction.reply({
      content: "invalid token/id was provided",
      flags: MessageFlags.Ephemeral,
    });
  }

  let clientId = null;
  let tokenData = null;
  tokenData = await getTokenData(input);
  if (tokenData) clientId = tokenData.id;
  else if (/^\d{17,20}$/.test(input)) clientId = input;

  if (!clientId) {
    return interaction.reply({
      content: "invalid token/id was provided",
      flags: MessageFlags.Ephemeral,
    });
  }

  const bot = await Stock.findOne({
    where: { clientId },
    include: [{ model: Subscriptions, as: "subscriptions" }],
  });
  tokenData = await getTokenData(bot.token);
  if (!bot) {
    return interaction.reply({
      content: "this bot is not registered in the system",
      flags: MessageFlags.Ephemeral,
    });
  }
  const inviteURL = `https://discord.com/oauth2/authorize?client_id=${clientId}&scope=bot&permissions=8`;
  const avatarURL = tokenData?.avatar
    ? `https://cdn.discordapp.com/avatars/${clientId}/${tokenData.avatar}.png?size=1024`
    : null;

  const container = new ContainerBuilder();

  const headerText = new TextDisplayBuilder().setContent(
    `# ℹ️ **Bot Information: ${bot.name ?? clientId}**`
  );

  const infoText = new TextDisplayBuilder().setContent(
    `**ID:** ${bot.clientId}\n` +
      `**Name:** ${bot.name ?? "N/A"}\n` +
      `**Type:** ${bot.type}\n` +
      `**Online:** ${bot.online}\n` +
      `**Controlled Guild ID:** ${bot.guildControllerId ?? "N/A"}`
  );
  const inviteButton = new ButtonBuilder()
    .setLabel("Invite Bot")
    .setStyle(ButtonStyle.Link)
    .setURL(inviteURL);
  const section = new SectionBuilder();
  if (avatarURL) {
    section.setThumbnailAccessory(new ThumbnailBuilder().setURL(avatarURL));
  } else {
    section.setButtonAccessory(inviteButton);
  }
  section.addTextDisplayComponents(infoText);

  container
    .addTextDisplayComponents(headerText)
    .addSeparatorComponents(
      new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)
    )
    .addSectionComponents(section);

  if (bot.subscriptions?.length) {
    bot.subscriptions.forEach((sub) => {
      const subText = new TextDisplayBuilder().setContent(
        `**Subscription ID:** ${sub.subscriptionId}\n` +
          `**Duration:** ${sub.duration}\n` +
          `**Begins At:** ${sub.beginsAt}\n` +
          `**Ends At:** ${sub.endsAt}`
      );
      container.addSeparatorComponents(new SeparatorBuilder());
      container.addTextDisplayComponents(subText);
    });
  } else {
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        "This bot is not part of any subscription."
      )
    );
  }
  if (avatarURL) {
    container
      .addSeparatorComponents(new SeparatorBuilder())
      .addActionRowComponents(
        new ActionRowBuilder().addComponents(inviteButton)
      );
  }

  await interaction.reply({
    components: [container],
    flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
  });
};
