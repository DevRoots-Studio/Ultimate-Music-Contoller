import {
  SlashCommandBuilder,
  ContainerBuilder,
  TextDisplayBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  SeparatorBuilder,
} from "discord.js";
import logger from "../../../shared/utils/logger.js";
import { formatTimeRemaining } from "../../../shared/utils/helpers.js";
import { CAPABILITIES } from "../../services/AuthorizationService.js";

export const data = new SlashCommandBuilder()
  .setName("controller")
  .setDescription("Main Controller management commands")
  .addSubcommandGroup((group) =>
    group
      .setName("bots")
      .setDescription("Manage and list music bots")
      .addSubcommand((subcommand) =>
        subcommand
          .setName("list")
          .setDescription("List all registered bots and their status")
          .addIntegerOption((option) =>
            option
              .setName("page")
              .setDescription("The page to view")
              .setMinValue(1),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("start")
          .setDescription("Start a managed bot instance")
          .addStringOption((option) =>
            option
              .setName("bot_id")
              .setDescription("Bot ID to start")
              .setRequired(true),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("stop")
          .setDescription("Stop a managed bot instance")
          .addStringOption((option) =>
            option
              .setName("bot_id")
              .setDescription("Bot ID to stop")
              .setRequired(true),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("restart")
          .setDescription("Restart a managed bot instance")
          .addStringOption((option) =>
            option
              .setName("bot_id")
              .setDescription("Bot ID to restart")
              .setRequired(true),
          ),
      ),
  )
  .addSubcommandGroup((group) =>
    group
      .setName("subscriptions")
      .setDescription("Manage subscription lifecycle and ownership")
      .addSubcommand((subcommand) =>
        subcommand
          .setName("create")
          .setDescription("Create a subscription container")
          .addStringOption((option) =>
            option
              .setName("owner_id")
              .setDescription("Owner user ID")
              .setRequired(true),
          )
          .addStringOption((option) =>
            option
              .setName("server_id")
              .setDescription("Server ID for the subscription")
              .setRequired(true),
          )
          .addStringOption((option) =>
            option
              .setName("duration")
              .setDescription("Subscription duration (for example 30d or 1mo)")
              .setRequired(true),
          )
          .addIntegerOption((option) =>
            option
              .setName("max_bots")
              .setDescription("Maximum bot capacity")
              .setMinValue(1),
          )
          .addStringOption((option) =>
            option
              .setName("prefix")
              .setDescription("Optional bot command prefix")
              .setMaxLength(10),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("delete")
          .setDescription("Delete a subscription and deprovision its bots")
          .addStringOption((option) =>
            option
              .setName("target")
              .setDescription("Subscription ID or bot ID")
              .setRequired(true),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("extend")
          .setDescription("Extend a subscription")
          .addStringOption((option) =>
            option
              .setName("target")
              .setDescription("Subscription ID or bot ID")
              .setRequired(true),
          )
          .addStringOption((option) =>
            option
              .setName("duration")
              .setDescription("Duration to add")
              .setRequired(true),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("reduce")
          .setDescription("Reduce subscription remaining time")
          .addStringOption((option) =>
            option
              .setName("target")
              .setDescription("Subscription ID or bot ID")
              .setRequired(true),
          )
          .addStringOption((option) =>
            option
              .setName("duration")
              .setDescription("Duration to subtract")
              .setRequired(true),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("freeze")
          .setDescription("Freeze a subscription")
          .addStringOption((option) =>
            option
              .setName("target")
              .setDescription("Subscription ID or bot ID")
              .setRequired(true),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("unfreeze")
          .setDescription("Unfreeze a subscription")
          .addStringOption((option) =>
            option
              .setName("target")
              .setDescription("Subscription ID or bot ID")
              .setRequired(true),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("cancel")
          .setDescription("Cancel a subscription")
          .addStringOption((option) =>
            option
              .setName("target")
              .setDescription("Subscription ID or bot ID")
              .setRequired(true),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("restore")
          .setDescription("Restore a cancelled or expired subscription")
          .addStringOption((option) =>
            option
              .setName("target")
              .setDescription("Subscription ID or bot ID")
              .setRequired(true),
          )
          .addStringOption((option) =>
            option
              .setName("duration")
              .setDescription("Duration to apply when restoring an expired subscription"),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("set_max_bots")
          .setDescription("Set the bot capacity for a subscription")
          .addStringOption((option) =>
            option
              .setName("target")
              .setDescription("Subscription ID or bot ID")
              .setRequired(true),
          )
          .addIntegerOption((option) =>
            option
              .setName("value")
              .setDescription("New maximum number of bots")
              .setMinValue(1)
              .setRequired(true),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("transfer")
          .setDescription("Transfer a subscription to a new owner")
          .addStringOption((option) =>
            option
              .setName("target")
              .setDescription("Subscription ID or bot ID")
              .setRequired(true),
          )
          .addStringOption((option) =>
            option
              .setName("owner_id")
              .setDescription("New owner user ID")
              .setRequired(true),
          ),
      ),
  )
  .addSubcommandGroup((group) =>
    group
      .setName("system")
      .setDescription("System administration and maintenance")
      .addSubcommand((subcommand) =>
        subcommand
          .setName("migrate")
          .setDescription("Legacy migration command retired in SQLite-only mode"),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("stats")
          .setDescription("Display advanced system and process statistics"),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("audit")
          .setDescription("View recent audit log entries")
          .addIntegerOption((option) =>
            option
              .setName("limit")
              .setDescription("Maximum number of log rows to show")
              .setMinValue(1)
              .setMaxValue(25),
          )
          .addStringOption((option) =>
            option
              .setName("category")
              .setDescription("Optional audit category filter"),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("integrity")
          .setDescription("Run integrity diagnostics across relational state"),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("notifications")
          .setDescription("Inspect or clear persisted notifications")
          .addStringOption((option) =>
            option
              .setName("action")
              .setDescription("Notification action")
              .setRequired(true)
              .addChoices(
                { name: "List", value: "list" },
                { name: "Clear", value: "clear" },
              ),
          )
          .addIntegerOption((option) =>
            option
              .setName("limit")
              .setDescription("Maximum number of notifications to show")
              .setMinValue(1)
              .setMaxValue(25),
          )
          .addStringOption((option) =>
            option
              .setName("type")
              .setDescription("Optional notification type filter"),
          )
          .addBooleanOption((option) =>
            option
              .setName("confirm")
              .setDescription("Required when clearing notifications"),
          ),
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("ramadan")
          .setDescription(
            "Enable or disable Ramadan mode (only Islamic content on all music bots)",
          )
          .addBooleanOption((option) =>
            option
              .setName("enable")
              .setDescription(
                "True to enable, false to disable. Omit to show current status.",
              ),
          ),
      ),
  );

export async function run({ interaction, client }) {
  const mainController = client.mainController;
  const capability = resolveControllerCapability(
    interaction.options.getSubcommandGroup(),
    interaction.options.getSubcommand(),
  );

  if (
    !(await mainController.authorizationService.requireSystemCapability(
      interaction,
      capability,
    ))
  ) {
    return;
  }

  const subcommand = interaction.options.getSubcommand();
  const group = interaction.options.getSubcommandGroup();

  if (group === "bots" && subcommand === "list") {
    await handleListBots(interaction, mainController);
  } else if (
    group === "bots" &&
    ["start", "stop", "restart"].includes(subcommand)
  ) {
    await handleBotLifecycle(interaction, mainController, subcommand);
  } else if (group === "subscriptions") {
    await handleSubscriptionAdmin(interaction, mainController, subcommand);
  } else if (group === "system" && subcommand === "migrate") {
    await handleMigration(interaction, mainController);
  } else if (group === "system" && subcommand === "stats") {
    await handleSystemStats(interaction, mainController);
  } else if (group === "system" && subcommand === "audit") {
    await handleAuditLogs(interaction, mainController);
  } else if (group === "system" && subcommand === "integrity") {
    await handleIntegrity(interaction, mainController);
  } else if (group === "system" && subcommand === "notifications") {
    await handleNotifications(interaction, mainController);
  } else if (group === "system" && subcommand === "ramadan") {
    await handleRamadan(interaction, mainController);
  }
}

function resolveControllerCapability(group, subcommand) {
  if (group === "bots") {
    return CAPABILITIES.SYSTEM_BOT_MANAGE;
  }

  if (group === "subscriptions") {
    return CAPABILITIES.SYSTEM_SUBSCRIPTION_MANAGE;
  }

  if (group === "system" && subcommand === "notifications") {
    return CAPABILITIES.SYSTEM_NOTIFICATIONS_MANAGE;
  }

  if (group === "system" && ["audit", "stats", "integrity"].includes(subcommand)) {
    return CAPABILITIES.SYSTEM_AUDIT_READ;
  }

  return CAPABILITIES.SYSTEM_SETTINGS_MANAGE;
}

async function handleMigration(interaction, mainController) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  await interaction.editReply(
    "ℹ️ Legacy JSON migration has been retired. This system now runs on SQLite only, and the old JSON import path has been removed.",
  );
}

async function handleSystemStats(interaction, mainController) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    const stats = await mainController.getStatistics();
    const tokenStats = await mainController.tokenManager.getStockStatus();

    const embed = new ContainerBuilder().addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `## 📊 System Statistics\n` +
          `**Uptime:** \`${Math.floor(stats.uptime / 3600)}h ${Math.floor((stats.uptime % 3600) / 60)}m\`\n` +
          `**Memory Usage:** \`${Math.round(stats.memoryUsage.rss / 1024 / 1024)}MB\` (RSS)\n\n` +
          `### 🤖 Bots & Subscriptions\n` +
          `**Total Bots:** \`${stats.subControllers.total}\`\n` +
          `**Online / Offline:** \`🟢 ${stats.subControllers.online} / 🔴 ${stats.subControllers.offline}\`\n` +
          `**Active Subs:** \`${stats.subscriptions.active}\`\n` +
          `**Expiring (7d):** \`${stats.subscriptions.expiring}\`\n\n` +
          `### 🗝️ Token Stock\n` +
          `**Total in Pool:** \`${tokenStats.total}\`\n` +
          `**Available:** \`🟢 ${tokenStats.available}\`\n` +
          `**Used:** \`🔴 ${tokenStats.used}\``,
      ),
    );

    await interaction.editReply({
      components: [embed],
      flags: MessageFlags.IsComponentsV2,
    });
  } catch (error) {
    await interaction.editReply(`❌ Failed to get stats: ${error.message}`);
  }
}

async function handleAuditLogs(interaction, mainController) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    const limit = interaction.options.getInteger("limit") || 10;
    const category = interaction.options.getString("category");
    const rows = await mainController.auditManager.listRecentLogs(limit, category);

    if (rows.length === 0) {
      return interaction.editReply("ℹ️ No audit log entries found.");
    }

    const content = rows
      .map((row) => {
        const timestamp = row.timestamp || row.created_at || "unknown";
        const target =
          row.bot_id ||
          row.target_id ||
          row.subscription_id ||
          row.server_id ||
          row.license_code ||
          "system";
        const summary = row.summary || row.action || "Unknown action";
        const details =
          formatCompactDetails(row.details_json || row.details) || "no details";
        return `• \`${timestamp}\` ${summary} | status=\`${row.status || "success"}\` | target=\`${target}\` | ${details}`;
      })
      .join("\n");

    const container = new ContainerBuilder().addTextDisplayComponents(
      new TextDisplayBuilder().setContent("## 📜 Recent Audit Logs"),
      new TextDisplayBuilder().setContent(content),
    );

    return interaction.editReply({
      components: [container],
      flags: MessageFlags.IsComponentsV2,
    });
  } catch (error) {
    logger.error("Audit log command failed", "ControllerCommand", error);
    await interaction.editReply(`❌ Failed: ${error.message}`);
  }
}

async function handleIntegrity(interaction, mainController) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    const issues = await mainController.integrityService.runAllChecks();
    const tokenHealth = await mainController.tokenManager.getPoolHealth();
    const issueSummary =
      issues.issues.length === 0
        ? "No integrity violations detected."
        : issues.issues
            .map((issue) => `• \`${issue.type}\`: ${issue.count}`)
            .join("\n");
    const stateSummary =
      tokenHealth.stateCounts.length === 0
        ? "No token rows found."
        : tokenHealth.stateCounts
            .map((row) => `• \`${row.status}\`: ${row.count}`)
            .join("\n");

    const container = new ContainerBuilder().addTextDisplayComponents(
      new TextDisplayBuilder().setContent("## 🧪 Integrity Diagnostics"),
      new TextDisplayBuilder().setContent(
        `### Token Pool\n` +
          `**Total:** \`${tokenHealth.stock.total}\`\n` +
          `**Available:** \`${tokenHealth.stock.available}\`\n` +
          `**Assigned:** \`${tokenHealth.stock.used}\`\n\n` +
          `### Token States\n${stateSummary}\n\n### Integrity Issues\n${issueSummary}`,
      ),
    );

    return interaction.editReply({
      components: [container],
      flags: MessageFlags.IsComponentsV2,
    });
  } catch (error) {
    logger.error("Integrity command failed", "ControllerCommand", error);
    await interaction.editReply(`❌ Failed: ${error.message}`);
  }
}

async function handleNotifications(interaction, mainController) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    const action = interaction.options.getString("action", true);
    const type = interaction.options.getString("type");

    if (action === "clear") {
      const confirm = interaction.options.getBoolean("confirm");
      if (!confirm) {
        return interaction.editReply(
          "❌ Clearing notifications requires `confirm: true`.",
        );
      }

      const cleared =
        await mainController.notificationService.clearNotifications(type);
      await mainController.auditManager?.log({
        category: "high",
        action: "Notifications Cleared",
        userId: interaction.user.id,
        details: {
          filterType: type || null,
          cleared,
        },
      });
      return interaction.editReply(
        `✅ Cleared \`${cleared}\` notifications${type ? ` for \`${type}\`` : ""}.`,
      );
    }

    const limit = interaction.options.getInteger("limit") || 10;
    const rows =
      await mainController.notificationService.listRecentNotifications(
        limit,
        type,
      );

    if (rows.length === 0) {
      return interaction.editReply("ℹ️ No notifications found.");
    }

    const content = rows
      .map((row) => {
        const target =
          row.user_id ||
          row.owner_id ||
          row.bot_id ||
          row.subscription_id ||
          row.server_id ||
          "system";
        const details =
          formatCompactDetails(row.payload_json || row.details) || "no details";
        return `• \`${row.created_at}\` \`${row.type}\` | target=\`${target}\` | ${details}`;
      })
      .join("\n");

    const container = new ContainerBuilder().addTextDisplayComponents(
      new TextDisplayBuilder().setContent("## 📨 Recent Notifications"),
      new TextDisplayBuilder().setContent(content),
    );

    return interaction.editReply({
      components: [container],
      flags: MessageFlags.IsComponentsV2,
    });
  } catch (error) {
    logger.error("Notifications command failed", "ControllerCommand", error);
    await interaction.editReply(`❌ Failed: ${error.message}`);
  }
}

async function handleRamadan(interaction, mainController) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    const enableOpt = interaction.options.getBoolean("enable");
    const systemSettings = mainController.systemSettingsRepository;

    if (enableOpt !== null) {
      if (!mainController.sqliteService.initialized) {
        return interaction.editReply(
          "❌ SQLite is not initialized. Ramadan mode is stored in the database.",
        );
      }
      systemSettings.setBoolean("feature.ramadan_mode_enabled", enableOpt);
      const botManager =
        mainController.subControllerManager?.localSubController?.botManager;
      if (botManager) {
        for (const musicBot of botManager.getAllBots()) {
          if (musicBot.config.subscription) {
            musicBot.config.subscription.ramadanModeEnabled = enableOpt;
          }
        }
      }
      await interaction.editReply(
        `🕋 **Ramadan mode** is now **${enableOpt ? "enabled" : "disabled"}** for all music bots.${enableOpt ? " Only Islamic content (Quran, nasheeds, lectures) will be allowed." : ""}`,
      );
      return;
    }

    const current = systemSettings.getBoolean(
      "feature.ramadan_mode_enabled",
      false,
    );
    await interaction.editReply(
      `🕋 **Ramadan mode** is currently **${current ? "enabled" : "disabled"}**. Use \`/controller system ramadan enable: true/false\` to change.${!mainController.sqliteService.initialized ? " (Database not in use; enable SQLite to toggle.)" : ""}`,
    );
  } catch (error) {
    logger.error("Ramadan command failed", "ControllerCommand", error);
    await interaction.editReply(`❌ Failed: ${error.message}`);
  }
}

function formatCompactDetails(rawValue) {
  if (!rawValue) {
    return "";
  }

  try {
    const parsed =
      typeof rawValue === "string" ? JSON.parse(rawValue) : rawValue;
    const serialized = JSON.stringify(parsed);
    return serialized.length > 140
      ? `${serialized.slice(0, 137)}...`
      : serialized;
  } catch {
    const serialized = String(rawValue);
    return serialized.length > 140
      ? `${serialized.slice(0, 137)}...`
      : serialized;
  }
}

async function handleBotLifecycle(interaction, mainController, action) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    const botId = interaction.options.getString("bot_id", true);
    const subscription =
      await mainController.subscriptionManager.getSubscription(botId);

    if (!subscription) {
      throw new Error("Subscription not found for the requested bot.");
    }

    const serverId = subscription.server_id || subscription.serverId;
    const lifecycleContext = {
      actorUserId: interaction.user.id,
      source: `controller_${action}`,
      serverId,
    };

    if (action === "start") {
      await mainController.subControllerManager.startBotInServer(
        botId,
        serverId,
        subscription,
        lifecycleContext,
      );
    } else if (action === "stop") {
      await mainController.subControllerManager.stopBotInServer(botId);
    } else if (action === "restart") {
      await mainController.subscriptionService.ensureStartable(
        botId,
        lifecycleContext,
      );
      await mainController.subControllerManager.stopBotInServer(botId);
      await new Promise((resolve) => setTimeout(resolve, 1000));
      await mainController.subControllerManager.startBotInServer(
        botId,
        serverId,
        subscription,
        { ...lifecycleContext, skipGuard: true },
      );
    } else {
      throw new Error(`Unsupported bot lifecycle action: ${action}`);
    }

    await mainController.auditManager?.log({
      category: "start_working",
      action: `Controller Bot ${action}`,
      userId: interaction.user.id,
      botId,
      serverId,
      details: {
        source: "controller_command",
        action,
        subscriptionId: subscription.id,
      },
    });

    await interaction.editReply(
      `✅ Bot \`${botId}\` ${action === "restart" ? "restart" : action} command dispatched.`,
    );
  } catch (error) {
    logger.error(
      `Failed bot lifecycle action: ${action}`,
      "ControllerCommand",
      error,
    );
    await interaction.editReply(`❌ Failed: ${error.message}`);
  }
}

async function handleSubscriptionAdmin(interaction, mainController, subcommand) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    if (subcommand === "create") {
      const ownerId = interaction.options.getString("owner_id", true);
      const serverId = interaction.options.getString("server_id", true);
      const duration = interaction.options.getString("duration", true);
      const maxBots = interaction.options.getInteger("max_bots") || 1;
      const prefix = interaction.options.getString("prefix") || "";

      const subscription =
        await mainController.subscriptionManager.createSubscriptionContainer(
          ownerId,
          serverId,
          duration,
          maxBots,
          prefix,
        );

      return interaction.editReply(
        `✅ Subscription \`${subscription.id}\` created for <@${ownerId}> with capacity \`${maxBots}\`.`,
      );
    }

    const target = interaction.options.getString("target", true);
    const subscription =
      await mainController.subscriptionManager.getSubscription(target);

    if (!subscription) {
      throw new Error("Subscription not found for the given target.");
    }

    if (subcommand === "delete") {
      const bots =
        subscription.bots || (subscription.botId ? [{ bot_id: subscription.botId }] : []);
      for (const bot of bots) {
        await mainController.subControllerManager.stopBotInServer(
          bot.bot_id || bot.botId,
        );
      }
      await mainController.subscriptionManager.deleteSubscription(subscription.id);
      return interaction.editReply(
        `✅ Subscription \`${subscription.id}\` deleted and associated bots stopped.`,
      );
    }

    if (subcommand === "extend") {
      const duration = interaction.options.getString("duration", true);
      await mainController.subscriptionManager.extendSubscription(
        subscription.id,
        duration,
      );
      return interaction.editReply(
        `✅ Subscription \`${subscription.id}\` extended by \`${duration}\`.`,
      );
    }

    if (subcommand === "reduce") {
      const duration = interaction.options.getString("duration", true);
      await mainController.subscriptionManager.reduceSubscription(
        subscription.id,
        duration,
      );
      return interaction.editReply(
        `✅ Subscription \`${subscription.id}\` reduced by \`${duration}\`.`,
      );
    }

    if (subcommand === "freeze") {
      await mainController.subscriptionManager.freezeSubscription(subscription.id);
      return interaction.editReply(`✅ Subscription \`${subscription.id}\` frozen.`);
    }

    if (subcommand === "unfreeze") {
      await mainController.subscriptionManager.unfreezeSubscription(subscription.id);
      return interaction.editReply(`✅ Subscription \`${subscription.id}\` unfrozen.`);
    }

    if (subcommand === "cancel") {
      await mainController.subscriptionManager.cancelSubscription(subscription.id);
      return interaction.editReply(`✅ Subscription \`${subscription.id}\` cancelled.`);
    }

    if (subcommand === "restore") {
      const duration = interaction.options.getString("duration");
      await mainController.subscriptionManager.restoreSubscription(
        subscription.id,
        duration,
      );
      return interaction.editReply(`✅ Subscription \`${subscription.id}\` restored.`);
    }

    if (subcommand === "set_max_bots") {
      const value = interaction.options.getInteger("value", true);
      await mainController.subscriptionManager.updateSubscriptionMaxBots(
        subscription.id,
        value,
      );
      return interaction.editReply(
        `✅ Subscription \`${subscription.id}\` max bot capacity set to \`${value}\`.`,
      );
    }

    if (subcommand === "transfer") {
      const ownerId = interaction.options.getString("owner_id", true);
      await mainController.subscriptionManager.transferSubscriptionOwnership(
        subscription.id,
        ownerId,
        interaction.user.id,
      );
      return interaction.editReply(
        `✅ Subscription \`${subscription.id}\` transferred to <@${ownerId}>.`,
      );
    }

    throw new Error(`Unsupported subscription action: ${subcommand}`);
  } catch (error) {
    logger.error(
      `Failed subscription admin action: ${subcommand}`,
      "ControllerCommand",
      error,
    );
    await interaction.editReply(`❌ Failed: ${error.message}`);
  }
}

async function handleListBots(interaction, mainController) {
  await interaction.deferReply();

  try {
    const allSubscriptions = (
      await mainController.subscriptionManager.getActiveSubscriptions()
    ).concat(
      await mainController.subscriptionManager.getExpiredSubscriptions(),
    );

    if (allSubscriptions.length === 0) {
      return interaction.editReply({
        content: "No bots are registered in the system.",
      });
    }

    // Grouping: server => subcontroller => bot
    const serverMap = new Map();

    for (const sub of allSubscriptions) {
      const serverId = sub.serverId || sub.server_id || "Global / Unknown";
      if (!serverMap.has(serverId)) {
        serverMap.set(serverId, []);
      }
      serverMap.get(serverId).push(sub);
    }

    const itemsPerPage = 5;
    const pages = [];
    const serverIds = Array.from(serverMap.keys());

    for (const serverId of serverIds) {
      const subs = serverMap.get(serverId);
      let serverName = "Unknown Server";
      try {
        const guild = await mainController.client.guilds
          .fetch(serverId)
          .catch(() => null);
        if (guild) serverName = guild.name;
      } catch (e) {
        logger.debug(
          `Failed to fetch guild ${serverId}: ${e.message}`,
          "ControllerCommand",
        );
      }

      let serverContent = `### 🏰 Server: ${serverName}\n`;
      serverContent += `╰── **🤖 SubController: Local**\n`;

      for (let j = 0; j < subs.length; j++) {
        const sub = subs[j];
        const isLastBot = j === subs.length - 1;

        // Multi-bot support logic
        const bots = sub.bots || (sub.botId ? [{ bot_id: sub.botId }] : []);

        for (let k = 0; k < bots.length; k++) {
          const bot = bots[k];
          const botId = bot.bot_id || bot.botId;
          const profile =
            await mainController.botProfileManager.getBotProfile(botId);
          const botName = profile?.name || "Unnamed Bot";

          const isRunning =
            mainController.subControllerManager.localSubController.botManager.isBotRunning(
              botId,
            );
          const botInstance =
            mainController.subControllerManager.localSubController.botManager.getBot(
              botId,
            );
          const isOnline = botInstance?.isOnline();

          let statusEmoji = "🔴";
          let statusText = "Offline";

          if (isRunning) {
            if (isOnline) {
              statusEmoji = "🟢";
              statusText = "Online";
            } else {
              statusEmoji = "🟡";
              statusText = "Starting/Connecting";
            }
          } else {
            const error =
              mainController.subControllerManager.localSubController.botManager.getBotError(
                botId,
              );
            if (error) {
              statusEmoji = "⚠️";
              statusText = `Error: ${error}`;
            }
          }

          const expiryDate = sub.end_date || sub.endDate;
          const expiry =
            new Date(expiryDate) < new Date()
              ? "Expired"
              : formatTimeRemaining(expiryDate);

          const isLastOfAll = isLastBot && k === bots.length - 1;
          const botPrefix = isLastOfAll ? "    ╰──" : "    ├──";
          const subPrefix = isLastOfAll ? "    " : "    │";

          serverContent += `${botPrefix} **${botName}** \`${botId}\`\n`;
          serverContent += `${subPrefix}       ┃ Status: ${statusEmoji} ${statusText}\n`;
          serverContent += `${subPrefix}       ╰ Expiry: ${expiry}\n`;
        }
      }

      pages.push(serverContent);
    }

    const CHUNK_SIZE = 3;
    const finalPages = [];
    for (let i = 0; i < pages.length; i += CHUNK_SIZE) {
      finalPages.push(pages.slice(i, i + CHUNK_SIZE).join("\n"));
    }

    let currentPage = (interaction.options.getInteger("page") || 1) - 1;
    if (currentPage < 0) currentPage = 0;
    if (currentPage >= finalPages.length) currentPage = finalPages.length - 1;
    if (finalPages.length === 0) currentPage = 0;

    const generatePayload = (pageIndex) => {
      if (finalPages.length === 0) return { content: "No servers found." };

      const infoContainer = new ContainerBuilder().addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `## 🤖 System Controller - Registered Bots\n` +
            finalPages[pageIndex] +
            `\n\n**Page ${pageIndex + 1} of ${finalPages.length} | Total Servers: ${pages.length}**`,
        ),
      );

      if (finalPages.length > 1) {
        infoContainer.addSeparatorComponents(new SeparatorBuilder());
        infoContainer.addActionRowComponents(
          new ActionRowBuilder().addComponents(
            new ButtonBuilder()
              .setCustomId(`controller_bots_list_prev_${pageIndex}`)
              .setEmoji("⬅️")
              .setLabel("Previous")
              .setStyle(ButtonStyle.Secondary)
              .setDisabled(pageIndex === 0),
            new ButtonBuilder()
              .setCustomId(`controller_bots_list_next_${pageIndex}`)
              .setEmoji("➡️")
              .setLabel("Next")
              .setStyle(ButtonStyle.Secondary)
              .setDisabled(pageIndex === finalPages.length - 1),
          ),
        );
      }

      return {
        components: [infoContainer],
        flags: MessageFlags.IsComponentsV2,
      };
    };

    const response = await interaction.editReply(generatePayload(currentPage));

    if (finalPages.length > 1) {
      const collector = response.createMessageComponentCollector({
        time: 300000,
      });

      collector.on("collect", async (i) => {
        if (i.user.id !== interaction.user.id) {
          return i.reply({
            content: "You cannot use these buttons.",
            flags: MessageFlags.Ephemeral,
          });
        }

        const parts = i.customId.split("_");
        const action = parts[3];
        const index = parts[4];
        let newIndex = parseInt(index);

        if (action === "prev") newIndex--;
        if (action === "next") newIndex++;

        await i.update(generatePayload(newIndex));
      });
    }
  } catch (error) {
    logger.error("Error in controller bots list", "ControllerCommand", error);
    await interaction.editReply({
      content: `❌ An error occurred: ${error.message}`,
    });
  }
}

export const options = {
  // CommandKit options
  deleted: false,
};
