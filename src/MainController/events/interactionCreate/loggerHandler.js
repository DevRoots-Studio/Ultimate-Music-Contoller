import { logInteraction } from "../../../shared/utils/interactionLogger.js";

/**
 * Global interaction logger hook for the Main Controller.
 * Powered by CommandKit's event loader.
 */
export default async function (interaction, client) {
  await logInteraction(interaction);
}
