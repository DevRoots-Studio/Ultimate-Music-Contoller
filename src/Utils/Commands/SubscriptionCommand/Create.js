import {
  Config,
  Guilds,
  Stock,
  Subscriptions,
} from "../../../Database/index.js";
import { MessageFlags } from "discord.js";

/**
 * @param {import('commandkit').SlashCommandProps} param0
 */
export default async function ({ interaction }) {
  await interaction.deferReply();
  const { options } = interaction;
  const guildId = options.getString("guild_id");
  const subscriber = options.getUser("subscriper");
  const duration = options.getString("duration");
  const botsCountRequested = options.getInteger("bots_count");

  // 1. Check if guild exists
  const guild = await Guilds.findByPk(guildId);
  const needsSubController = !guild;

  // 2. Calculate required bots (including subcontroller if needed)
  const requiredBots = needsSubController
    ? botsCountRequested + 1
    : botsCountRequested;

  // 3. Check available stock
  const availableBots = await Stock.findAll({ where: { type: "unused" } });
  if (availableBots.length < requiredBots) {
    return interaction.editReply({
      content: "There is not enough stock.",
      flags: MessageFlags.Ephemeral,
    });
  }

  // 4. If needed, create the guild and assign a subcontroller
  let subControllerBot = null;
  if (needsSubController) {
    subControllerBot = availableBots.shift();
    await Guilds.create({
      guildId,
      // ...other default fields...
    });
    await subControllerBot.update({
      type: "sub",
      guildControllerId: guildId,
    });
  }

  // Now, availableBots contains only unused bots (excluding the subcontroller)
  const botsForSubscription = availableBots.slice(0, botsCountRequested);

  // Make sure botsForSubscription are valid Stock instances with correct PKs

  // 6. Create the subscription
  const durationMs = parseDuration(duration);
  const endsAt = durationMs === null ? null : new Date(Date.now() + durationMs);

  const subscription = await Subscriptions.create({
    guildId,
    duration,
    subscriper: subscriber.id,
    beginsAt: new Date(),
    endsAt,
    ownerId: subscriber.id,
    adminsIds: JSON.stringify([subscriber.id]),
  });

  // 7. Associate bots with the subscription
  await subscription.addBots(botsForSubscription);

  // 8. Mark bots as "music"
  await Promise.all(
    botsForSubscription.map((bot) => bot.update({ type: "music" }))
  );

  // 9. Respond
  return interaction.editReply({
    content: `Subscription created for guild ${guildId} with ${botsCountRequested} bots.`,
    flags: MessageFlags.Ephemeral,
  });
}

// Helper to parse duration string (e.g., "30d" -> ms)
function parseDuration(durationStr) {
  if (durationStr === "0") return null; // Lifetime
  const match = durationStr.match(/^(\d+)([ymd])$/);
  if (!match) return 0;
  const value = parseInt(match[1]);
  const unit = match[2];
  switch (unit) {
    case "y":
      return value * 365 * 24 * 60 * 60 * 1000; // Approximate year
    case "m":
      return value * 30 * 24 * 60 * 60 * 1000; // Approximate month
    case "d":
      return value * 24 * 60 * 60 * 1000;
    default:
      return 0;
  }
}
