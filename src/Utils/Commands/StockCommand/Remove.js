import { MessageFlags } from "discord.js";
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
export default async ({ interaction }) => {
  const input = interaction.options.getString("token");
  if (!input) {
    return interaction.reply({
      content: "invalid token/id was provided",
      flags: MessageFlags.Ephemeral,
    });
  }

  let clientId = null;

  // جرّب أولاً إذا كان توكن
  const tokenData = await getTokenData(input);
  if (tokenData) {
    clientId = tokenData.id;
  } else if (/^\d{17,20}$/.test(input)) {
    // إذا كان شكل إيدي
    clientId = input;
  }

  if (!clientId) {
    return interaction.reply({
      content: "invalid token/id was provided",
      flags: MessageFlags.Ephemeral,
    });
  }

  const exists = await Stock.findOne({ where: { clientId } });
  if (!exists) {
    return interaction.reply({
      content: "this bot is not registered in the system",
      flags: MessageFlags.Ephemeral,
    });
  }
  if (exists.type !== "unused") {
    return interaction.reply({
      content: "you cant remove this token because its already in use",
    });
  }
  await Stock.destroy({ where: { clientId } });

  return interaction.reply({
    content: `🗑️ Bot with ID \`${clientId}\` has been removed from the system.`,
    flags: MessageFlags.Ephemeral,
  });
};
