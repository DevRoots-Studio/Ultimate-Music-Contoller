import { Add, Info, Remove } from "../Utils/Commands/StockCommand/index.js";
/**
 * @typedef {import('commandkit').CommandData} CommandData
 * @typedef {import('commandkit').SlashCommandProps} SlashCommandProps
 *  @typedef {import('commandkit').CommandOptions} CommandOptions
 */

import { ApplicationCommandOptionType } from "discord.js";

/**
 * @type {CommandData}
 */
export const data = {
  name: "stock",
  description: "Stock management commands",
  options: [
    {
      name: "add",
      description: "Add a stock",
      type: ApplicationCommandOptionType.Subcommand,
      options: [
        {
          name: "token",
          description: "The token of the stock",
          type: ApplicationCommandOptionType.String,
          required: true,
        },
      ],
    },
    {
      name: "remove",
      description: "Remove a stock",
      type: ApplicationCommandOptionType.Subcommand,
      options: [
        {
          name: "token",
          description: "The token or client id of the stock",
          type: ApplicationCommandOptionType.String,
          required: true,
        },
      ],
    },
    {
      name: "info",
      description: "Info a stock",
      type: ApplicationCommandOptionType.Subcommand,
      options: [
        {
          name: "token",
          description: "The token or client id of the stock",
          type: ApplicationCommandOptionType.String,
        },
      ],
    },
  ],
};
/**
 * @param {import('commandkit').SlashCommandProps} param0
 */
export async function run({ interaction, client, handler }) {
  const { options } = interaction;
  const subcommand = options.getSubcommand();
  switch (subcommand) {
    case "add":
      await Add({ interaction, client, handler });
      break;
    case "remove":
      await Remove({ interaction, client, handler });
      break;
    case "info":
      await Info({ interaction, client, handler });
      break;
  }
}
/**
 * @type {CommandOptions}
 */
export const options = {
  ownersOnly: true,
};
