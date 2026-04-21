import { SlashCommandBuilder } from "discord.js";

export const data = new SlashCommandBuilder()
  .setName("help")
  .setDescription(
    "Browse the full controller, subscription, and bot help tree",
  );

export async function run({ interaction, client }) {
  return client.mainController.helpService.showRoot(interaction);
}
