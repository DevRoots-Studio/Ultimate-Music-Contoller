import {
  MessageFlags,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  SectionBuilder,
  ButtonBuilder,
  ButtonStyle,
  ThumbnailBuilder,
  ActionRowBuilder,
} from "discord.js";
import { Stock } from "../../../Database/index.js";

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
export default async ({ interaction, client }) => {
  const token = interaction.options.getString("token");
  if (!token) {
    return interaction.reply({
      content: "invalid token was provided",
      flags: MessageFlags.Ephemeral,
    });
  }

  const tokenData = await getTokenData(token);
  if (!tokenData) {
    return interaction.reply({
      content: "invalid token was provided",
      flags: MessageFlags.Ephemeral,
    });
  }
  if (tokenData.id === client.user.id) {
    return interaction.reply({
      content: "you cant add the main controller to the stock",
      flags: MessageFlags.Ephemeral,
    });
  }
  const isExists = await Stock.findByPk(tokenData.id);
  if (isExists) {
    return interaction.reply({
      content: "this token is already registered in the system",
      flags: MessageFlags.Ephemeral,
    });
  }
  await Stock.create({
    clientId: tokenData.id,
    token,
    type: "unused",
    name: tokenData.username,
  });
  const avatarURL = tokenData.avatar
    ? `https://cdn.discordapp.com/avatars/${tokenData.id}/${tokenData.avatar}.png?size=1024`
    : null;

  const inviteURL = `https://discord.com/oauth2/authorize?client_id=${tokenData.id}&scope=bot&permissions=8`;

  const headerText = new TextDisplayBuilder().setContent(
    `# ✅ **<@${tokenData.id}> Has Been Added Successfully**`
  );

  const infoTitle = new TextDisplayBuilder().setContent(
    "**Bot Informations:**"
  );

  const infoText = new TextDisplayBuilder().setContent(
    `**ID:** ${tokenData.id}\n**Username:** ${tokenData.username}#${
      tokenData.discriminator
    }\n**Bot:** ${tokenData.bot ?? true}`
  );

  const thumbnail = avatarURL ? new ThumbnailBuilder().setURL(avatarURL) : null;

  const inviteButton = new ButtonBuilder()
    .setLabel("Invite Bot")
    .setStyle(ButtonStyle.Link)
    .setURL(inviteURL);
  const container = new ContainerBuilder();

  const section = new SectionBuilder();
  if (thumbnail) section.setThumbnailAccessory(thumbnail);

  section.addTextDisplayComponents(infoText);

  container
    .addTextDisplayComponents(headerText)
    .addSeparatorComponents(
      new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)
    )
    .addTextDisplayComponents(infoTitle)
    .addSectionComponents(section);
  if (thumbnail) {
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
