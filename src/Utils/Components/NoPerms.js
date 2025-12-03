import {
  Colors,
  ContainerBuilder,
  SeparatorBuilder,
  TextDisplayBuilder,
} from "discord.js";

export const NoPermissions = (interactionType = "Command") => {
  const container = new ContainerBuilder()
    .setAccentColor(Colors.Red)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent("# **❌ You Dont Have Permissions**")
    )
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `You Dont Have Permissions To Use This ${interactionType}\n If you think this is a mistake, please contact support.`
      )
    );
  return container;
};
