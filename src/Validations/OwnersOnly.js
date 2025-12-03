import { MessageFlags } from "discord.js";
import { Config } from "../Database/index.js";
import { NoPermissions } from "../Utils/Components/index.js";
/**
 *
 * @param {import('commandkit').ValidationFunctionProps} param0
 */
export default async function ({ interaction, commandObj, client }) {
  if (commandObj?.options?.ownersOnly) {
    const owners = await Config.get("owners");
    if (owners.includes(interaction.user.id)) {
      return;
    } else {
      const container = NoPermissions();
      interaction.reply({
        components: [container],
        flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2],
      });
      return true;
    }
  }
  return;
}
