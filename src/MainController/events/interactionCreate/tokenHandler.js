import { MessageFlags } from "discord.js";
import logger from "../../../shared/utils/logger.js";

export default async function (interaction, client) {
  if (!interaction.isModalSubmit()) return;

  const mainController = client.mainController;

  if (interaction.customId === "modal_token_add") {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const token = interaction.fields.getTextInputValue("token");
    const notes = interaction.fields.getTextInputValue("notes") || "";

    try {
      // 1. Extract Client ID from token
      // Discord tokens are base64encodedClientId.timestamp.hmac
      const parts = token.split(".");
      if (parts.length !== 3) {
        throw new Error("Invalid token format.");
      }

      let clientId;
      try {
        clientId = Buffer.from(parts[0], "base64").toString();
      } catch (err) {
        throw new Error("Could not extract Client ID from token.");
      }

      if (!/^\d+$/.test(clientId)) {
        throw new Error("Extracted Client ID is invalid.");
      }

      // 2. Validate token with Discord API
      const isValid =
        await mainController.tokenStockService.validateToken(token);
      if (!isValid) {
        throw new Error(
          "Token validation failed. The token is either invalid or has been revoked.",
        );
      }

      // 3. Add to stock
      await mainController.tokenManager.addTokenToStock(
        clientId,
        token,
        interaction.user.id,
        notes,
      );

      await interaction.editReply({
        content: `✅ **Token Added Successfully!**\nClient ID: \`${clientId}\`\nStatus: \`🟢 Available\`\nNotes: \`${notes || "None"}\``,
      });
    } catch (error) {
      logger.error("Failed to add token to stock", "tokenHandler", error);
      await interaction.editReply(`❌ **Error:** ${error.message}`);
    }
  }
}
