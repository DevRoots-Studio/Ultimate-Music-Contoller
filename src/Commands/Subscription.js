import {
  Create,
  Extend,
  Info,
  Remove,
} from "../Utils/Commands/SubscriptionCommand/index.js";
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
  name: "subscriptions",
  description: "manage subscriptions system",
  options: [
    {
      name: "create",
      description: "create a new subscription",
      type: ApplicationCommandOptionType.Subcommand,
      options: [
        {
          name: "guild_id",
          description: "the ID of the subscriber's server",
          type: ApplicationCommandOptionType.String,
          required: true,
        },
        {
          name: "subscriper",
          description: "the user who owns the subscription",
          type: ApplicationCommandOptionType.User,
          required: true,
        },
        {
          name: "duration",
          description: "the duration of the subscription (e.g., 30d, 1m, 1y)",
          type: ApplicationCommandOptionType.String,
          required: true,
        },
        {
          name: "bots_count",
          description: "number of music bots included in the subscription",
          type: ApplicationCommandOptionType.Integer,
          required: true,
        },
      ],
    },
    {
      name: "delete",
      description: "delete an existing subscription",
      type: ApplicationCommandOptionType.Subcommand,
      options: [
        {
          name: "subscriptio_id",
          description: "the ID of the subscription to delete",
          type: ApplicationCommandOptionType.String,
          required: true,
        },
      ],
    },
    {
      name: "extend",
      description: "extend the duration of a subscription by adding extra time",
      type: ApplicationCommandOptionType.Subcommand,
      options: [
        {
          name: "subscriptio_id",
          description: "the ID of the subscription to extend",
          type: ApplicationCommandOptionType.String,
          required: true,
        },
        {
          name: "duration",
          description: "the extra duration to add (e.g., 7d, 15d, 1m)",
          type: ApplicationCommandOptionType.String,
          required: true,
        },
      ],
    },
    {
      name: "info",
      description: "get details about a subscription",
      type: ApplicationCommandOptionType.Subcommand,
      options: [
        {
          name: "subscriptio_id",
          description: "the ID of the subscription (leave empty to list all)",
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
    case "create":
      await Create({ interaction, client, handler });
      break;
    case "delete":
      await Remove({ interaction, client, handler });
      break;
    case "extend":
      await Extend({ interaction, client, handler });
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
