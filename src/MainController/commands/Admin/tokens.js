import {
  SlashCommandBuilder,
  MessageFlags,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ActionRowBuilder,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  Colors,
  Client,
  GatewayIntentBits,
} from "discord.js";
import TokenRepository from "../../../shared/database/repositories/TokenRepository.js";
import { CAPABILITIES } from "../../services/AuthorizationService.js";

export const data = new SlashCommandBuilder()
  .setName("tokens")
  .setDescription("Manage bot token stock (Owner Only)")
  .addSubcommand((sub) =>
    sub.setName("add").setDescription("Add a new token to the stock pool"),
  )
  .addSubcommand((sub) =>
    sub
      .setName("list")
      .setDescription("List all tokens in stock")
      .addStringOption((opt) =>
        opt
          .setName("filter")
          .setDescription("Filter by status")
          .addChoices(
            { name: "All", value: "all" },
            { name: "Available", value: "available" },
            { name: "Used", value: "used" },
            { name: "Invalid", value: "invalid" },
          ),
      ),
  )
  .addSubcommand((sub) =>
    sub.setName("stats").setDescription("Show current stock statistics"),
  )
  .addSubcommand((sub) =>
    sub
      .setName("remove")
      .setDescription("Remove a token from stock")
      .addStringOption((opt) =>
        opt
          .setName("client_id")
          .setDescription("Client ID of the token to remove")
          .setRequired(true),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("replace")
      .setDescription("Replace the secret for an existing token")
      .addStringOption((opt) =>
        opt
          .setName("client_id")
          .setDescription("Client ID of the token to replace")
          .setRequired(true),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("state")
      .setDescription("Change the lifecycle state of a token")
      .addStringOption((opt) =>
        opt
          .setName("client_id")
          .setDescription("Client ID of the token to update")
          .setRequired(true),
      )
      .addStringOption((opt) =>
        opt
          .setName("value")
          .setDescription("New token state")
          .setRequired(true)
          .addChoices(
            { name: "Active", value: "active" },
            { name: "Broken", value: "broken" },
            { name: "Disabled", value: "disabled" },
          ),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("health")
      .setDescription("Show token pool health and integrity issues"),
  )
  .addSubcommand((sub) =>
    sub.setName("test").setDescription("Test all tokens in stock pool"),
  );

export async function run({ interaction, client }) {
  const mainController = client.mainController;
  const tokenRepository = new TokenRepository();

  if (
    !(await mainController.authorizationService.requireSystemCapability(
      interaction,
      CAPABILITIES.SYSTEM_TOKEN_MANAGE,
    ))
  ) {
    return;
  }

  const subcommand = interaction.options.getSubcommand();

  if (subcommand === "add") {
    // Show modal for token entry
    const modal = new ModalBuilder()
      .setCustomId("modal_token_add")
      .setTitle("Add Bot Token to Stock");

    const tokenInput = new TextInputBuilder()
      .setCustomId("token")
      .setLabel("Discord Bot Token")
      .setStyle(TextInputStyle.Paragraph)
      .setPlaceholder("Paste token here...")
      .setRequired(true);

    const notesInput = new TextInputBuilder()
      .setCustomId("notes")
      .setLabel("Notes (Optional)")
      .setStyle(TextInputStyle.Short)
      .setPlaceholder("e.g. Free Tier, Dev Account")
      .setRequired(false);

    modal.addComponents(
      new ActionRowBuilder().addComponents(tokenInput),
      new ActionRowBuilder().addComponents(notesInput),
    );

    return await interaction.showModal(modal);
  }

  if (subcommand === "replace") {
    const clientId = interaction.options.getString("client_id", true);
    const token = tokenRepository.findByClientId(clientId);

    if (!token) {
      return interaction.reply({
        content: `❌ Token with client ID \`${clientId}\` not found.`,
        flags: MessageFlags.Ephemeral,
      });
    }

    const modal = new ModalBuilder()
      .setCustomId(`modal_token_replace_${clientId}`)
      .setTitle(`Replace Token ${clientId}`);

    const tokenInput = new TextInputBuilder()
      .setCustomId("token")
      .setLabel("Discord Bot Token")
      .setStyle(TextInputStyle.Paragraph)
      .setPlaceholder("Paste replacement token here...")
      .setRequired(true);

    modal.addComponents(new ActionRowBuilder().addComponents(tokenInput));
    return await interaction.showModal(modal);
  }

  if (subcommand === "stats") {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const stats = await mainController.tokenManager.getStockStatus();

    const container = new ContainerBuilder()
      .setAccentColor(Colors.Green)
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent("## 📊 Token Stock Statistics"),
        new TextDisplayBuilder().setContent(
          `**Total Tokens:** \`${stats.total}\`\n` +
            `**Available:** \`${stats.available}\`\n` +
            `**Used:** \`${stats.used}\``,
        ),
      );

    return await interaction.editReply({
      components: [container],
      flags: MessageFlags.IsComponentsV2,
    });
  }

  if (subcommand === "list") {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const filter = interaction.options.getString("filter") || "all";
    const tokens = tokenRepository.listTokens(filter);

    if (tokens.length === 0) {
      return await interaction.editReply(
        `No tokens found with filter: \`${filter}\``,
      );
    }

    const container = new ContainerBuilder()
      .setAccentColor(Colors.Blurple)
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(`## 📋 Token List (${filter})`),
        new TextDisplayBuilder().setContent(
          tokens
            .slice(0, 15)
            .map(
              (t) =>
                `• **${t.client_id}** - ${
                  t.is_used
                    ? `🔴 Used by \`${t.used_by_bot_id}\``
                    : "🟢 Available"
                } ${t.is_valid ? "" : "⚠️ INVALID"}`,
            )
            .join("\n") +
            (tokens.length > 15
              ? `\n\n*...and ${tokens.length - 15} more*`
              : ""),
        ),
      );

    return await interaction.editReply({
      components: [container],
      flags: MessageFlags.IsComponentsV2,
    });
  }

  if (subcommand === "remove") {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const clientId = interaction.options.getString("client_id");

    const token = tokenRepository.findByClientId(clientId);

    if (!token) {
      return await interaction.editReply(
        `❌ Token with client ID \`${clientId}\` not found.`,
      );
    }

    if (token.is_used) {
      return await interaction.editReply(
        `❌ Cannot remove token \`${clientId}\` because it is currently in use by bot \`${token.used_by_bot_id}\`.`,
      );
    }

    tokenRepository.deleteByClientId(clientId);
    return await interaction.editReply(
      `✅ Token \`${clientId}\` removed from stock.`,
    );
  }

  if (subcommand === "state") {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const clientId = interaction.options.getString("client_id", true);
    const value = interaction.options.getString("value", true);

    const updated = await mainController.tokenManager.setTokenState(
      clientId,
      value,
      interaction.user.id,
    );

    return await interaction.editReply(
      `✅ Token \`${clientId}\` state updated to \`${updated.status}\`.`,
    );
  }

  if (subcommand === "health") {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const health = await mainController.tokenManager.getPoolHealth();
    const issueSummary =
      health.integrity.issues.length === 0
        ? "No integrity issues detected."
        : health.integrity.issues
            .map((issue) => `• \`${issue.type}\`: ${issue.count}`)
            .join("\n");
    const stateSummary =
      health.stateCounts.length === 0
        ? "No token rows found."
        : health.stateCounts
            .map((row) => `• \`${row.status}\`: ${row.count}`)
            .join("\n");

    const container = new ContainerBuilder()
      .setAccentColor(
        health.integrity.issues.length === 0 ? Colors.Green : Colors.Orange,
      )
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent("## 🩺 Token Pool Health"),
        new TextDisplayBuilder().setContent(
          `**Total:** \`${health.stock.total}\`\n` +
            `**Available:** \`${health.stock.available}\`\n` +
            `**Assigned:** \`${health.stock.used}\`\n\n` +
            `### States\n${stateSummary}\n\n### Integrity\n${issueSummary}`,
        ),
      );

    return await interaction.editReply({
      components: [container],
      flags: MessageFlags.IsComponentsV2,
    });
  }

  if (subcommand === "test") {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    await interaction.editReply("⏳ Testing tokens... this may take a while.");

    // In a real scenario, we'd trigger the stock service to refresh
    // For now, let's just trigger it and report
    await mainController.tokenStockService.refreshTokens();

    return await interaction.editReply(
      "✅ Token health check complete! Use `/tokens stats` to see results.",
    );
  }
}

export const options = {
  // Option to make it dev-only or guild-only if needed
};
