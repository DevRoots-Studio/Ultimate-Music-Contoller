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
      const clientId = extractClientIdFromToken(token);

      // 2. Validate token with Discord API
      const isValid =
        await mainController.tokenStockService.validateToken(token);
      if (!isValid) {
        throw new Error(
          "Token validation failed. The token is either invalid or has been revoked.",
        );
      }

      const stored =
        await mainController.tokenLifecycleService.addValidatedTokenToPool({
          clientId,
          token,
          notes,
          actorUserId: interaction.user.id,
        });

      await interaction.editReply({
        content:
          `✅ **Token Added Successfully!**\nClient ID: \`${clientId}\`\n` +
          `Status: \`${stored.status}\`\n` +
          `Notes: \`${notes || "None"}\``,
      });
    } catch (error) {
      logger.error("Failed to add token to stock", "tokenHandler", error);
      await interaction.editReply(`❌ **Error:** ${error.message}`);
    }
  }

  if (interaction.customId.startsWith("modal_token_replace_")) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const expectedClientId = interaction.customId.replace(
      "modal_token_replace_",
      "",
    );
    const token = interaction.fields.getTextInputValue("token");

    try {
      const extractedClientId = extractClientIdFromToken(token);
      if (extractedClientId !== expectedClientId) {
        throw new Error(
          `Replacement token client ID mismatch. Expected ${expectedClientId}, received ${extractedClientId}.`,
        );
      }

      const isValid =
        await mainController.tokenStockService.validateToken(token);
      if (!isValid) {
        throw new Error(
          "Token validation failed. The token is either invalid or has been revoked.",
        );
      }

      const updated =
        await mainController.tokenLifecycleService.replaceValidatedTokenSecret({
          clientId: expectedClientId,
          token,
          actorUserId: interaction.user.id,
          restartAssignedBot: false,
          source: "system_token_replace",
        });

      await interaction.editReply({
        content:
          `✅ **Token Replaced Successfully!**\nClient ID: \`${expectedClientId}\`\n` +
          `Status: \`${updated.status}\``,
      });
    } catch (error) {
      logger.error("Failed to replace token in stock", "tokenHandler", error);
      await interaction.editReply(`❌ **Error:** ${error.message}`);
    }
  }

  if (interaction.customId.startsWith("modal_token_rotate_")) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const expectedClientId = interaction.customId.replace(
      "modal_token_rotate_",
      "",
    );
    const token = interaction.fields.getTextInputValue("token");

    try {
      const extractedClientId = extractClientIdFromToken(token);
      if (extractedClientId !== expectedClientId) {
        throw new Error(
          `Rotation token client ID mismatch. Expected ${expectedClientId}, received ${extractedClientId}.`,
        );
      }

      const isValid =
        await mainController.tokenStockService.validateToken(token);
      if (!isValid) {
        throw new Error(
          "Token validation failed. The token is either invalid or has been revoked.",
        );
      }

      const updated =
        await mainController.tokenLifecycleService.replaceValidatedTokenSecret({
          clientId: expectedClientId,
          token,
          actorUserId: interaction.user.id,
          restartAssignedBot: true,
          source: "system_token_rotate",
        });

      await interaction.editReply({
        content:
          `✅ **Token Rotated Successfully!**\nClient ID: \`${expectedClientId}\`\n` +
          `Status: \`${updated.status}\`\n` +
          `Assigned Bot: \`${updated.used_by_bot_id || "none"}\``,
      });
    } catch (error) {
      logger.error("Failed to rotate token in stock", "tokenHandler", error);
      await interaction.editReply(`❌ **Error:** ${error.message}`);
    }
  }
}

function extractClientIdFromToken(token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) {
    throw new Error("Invalid token format.");
  }

  let clientId;
  try {
    clientId = Buffer.from(parts[0], "base64").toString();
  } catch (error) {
    throw new Error("Could not extract Client ID from token.");
  }

  if (!/^\d+$/.test(clientId)) {
    throw new Error("Extracted Client ID is invalid.");
  }

  return clientId;
}
