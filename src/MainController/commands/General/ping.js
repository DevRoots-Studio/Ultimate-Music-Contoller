import { SlashCommandBuilder } from "discord.js";

export const data = new SlashCommandBuilder()
  .setName("ping")
  .setDescription("Replies with Pong! and latency.");

export function run({ interaction, client }) {
  interaction.reply(
    `Pong! 🏓\nLatency: ${
      Date.now() - interaction.createdTimestamp
    }ms\nAPI Latency: ${Math.round(client.ws.ping)}ms`,
  );
}

export const options = {
  // CommandKit options
};
