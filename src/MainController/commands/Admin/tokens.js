import {
  SlashCommandBuilder,
  MessageFlags,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ActionRowBuilder,
  EmbedBuilder,
  Client,
  GatewayIntentBits,
} from "discord.js";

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
    sub.setName("test").setDescription("Test all tokens in stock pool"),
  );

export async function run({ interaction, client }) {
  const mainController = client.mainController;

  // Check permissions
  if (!(await mainController.isOwner(interaction.user.id))) {
    return interaction.reply({
      content: "❌ You do not have permission to use this command.",
      flags: MessageFlags.Ephemeral,
    });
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

  if (subcommand === "stats") {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const stats = await mainController.tokenManager.getStockStatus();

    const embed = new EmbedBuilder()
      .setTitle("📊 Token Stock Statistics")
      .setColor("#00ff00")
      .addFields(
        { name: "Total Tokens", value: `\`${stats.total}\``, inline: true },
        {
          name: "Available",
          value: `\`${stats.available}\``,
          inline: true,
        },
        { name: "Used", value: `\`${stats.used}\``, inline: true },
      )
      .setTimestamp();

    return await interaction.editReply({ embeds: [embed] });
  }

  if (subcommand === "list") {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const filter = interaction.options.getString("filter") || "all";

    let sql = "SELECT * FROM tokens";
    const params = [];

    if (filter === "available") sql += " WHERE is_used = 0 AND is_valid = 1";
    else if (filter === "used") sql += " WHERE is_used = 1";
    else if (filter === "invalid") sql += " WHERE is_valid = 0";

    const tokens = mainController.sqliteService.all(sql, params);

    if (tokens.length === 0) {
      return await interaction.editReply(
        `No tokens found with filter: \`${filter}\``,
      );
    }

    const embed = new EmbedBuilder()
      .setTitle(`📋 Token List (${filter})`)
      .setColor("#3498db")
      .setDescription(
        tokens
          .slice(0, 10)
          .map(
            (t) =>
              `• **${t.client_id}** - ${
                t.is_used
                  ? `🔴 Used by \`${t.used_by_bot_id}\``
                  : "🟢 Available"
              } ${t.is_valid ? "" : "⚠️ INVALID"}`,
          )
          .join("\n") +
          (tokens.length > 10 ? `\n\n*...and ${tokens.length - 10} more*` : ""),
      )
      .setTimestamp();

    return await interaction.editReply({ embeds: [embed] });
  }

  if (subcommand === "remove") {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const clientId = interaction.options.getString("client_id");

    const token = mainController.sqliteService.get(
      "SELECT * FROM tokens WHERE client_id = ?",
      [clientId],
    );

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

    mainController.sqliteService.run("DELETE FROM tokens WHERE client_id = ?", [
      clientId,
    ]);
    return await interaction.editReply(
      `✅ Token \`${clientId}\` removed from stock.`,
    );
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
