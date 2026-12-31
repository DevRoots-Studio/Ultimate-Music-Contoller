export default async function (interaction, client) {
  if (!interaction.isStringSelectMenu() && !interaction.isButton()) {
    return;
  }

  const mainController = client.mainController;
  if (!mainController?.helpService) {
    return;
  }

  if (
    interaction.isStringSelectMenu() &&
    interaction.customId === "help_select"
  ) {
    const targetState = interaction.values[0];
    if (!targetState) {
      return;
    }

    await mainController.helpService.navigate(interaction, targetState);
    return;
  }

  if (!interaction.isButton()) {
    return;
  }

  if (interaction.customId.startsWith("help_back|")) {
    const targetState =
      interaction.customId.slice("help_back|".length) || "home";
    await mainController.helpService.navigate(interaction, targetState);
    return;
  }

  if (interaction.customId === "help_home") {
    await mainController.helpService.navigate(interaction, "home");
    return;
  }

  if (interaction.customId.startsWith("help_refresh|")) {
    const targetState =
      interaction.customId.slice("help_refresh|".length) || "home";
    await mainController.helpService.navigate(interaction, targetState);
  }
}
