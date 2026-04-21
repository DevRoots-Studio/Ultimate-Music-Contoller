import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Colors,
  ContainerBuilder,
  MessageFlags,
  SeparatorBuilder,
  StringSelectMenuBuilder,
  TextDisplayBuilder,
} from "discord.js";
import logger from "../../shared/utils/logger.js";
import { CAPABILITIES } from "./AuthorizationService.js";

const ROOT_OPTIONS = [
  {
    label: "Subscriptions",
    description: "Lifecycle, ownership, scaling, and your live subscriptions.",
    value: "section:subscriptions",
    emoji: "📦",
  },
  {
    label: "Tokens",
    description: "Token pool states, lifecycle rules, and owner controls.",
    value: "section:tokens",
    emoji: "🔑",
  },
  {
    label: "Bots",
    description: "Runtime model, manageable bots, routing, and controls.",
    value: "section:bots",
    emoji: "🤖",
  },
  {
    label: "Users",
    description:
      "Guest access, public slash commands, redeem, and music commands.",
    value: "section:users",
    emoji: "👤",
  },
  {
    label: "Administrators",
    description:
      "Subscription admin capabilities, limits, and managed subscriptions.",
    value: "section:administrators",
    emoji: "🛡️",
  },
  {
    label: "System Owners",
    description: "Full /system surface, observability, resets, and settings.",
    value: "section:system-owners",
    emoji: "👑",
  },
];

const MUSIC_COMMAND_GROUPS = {
  playback: [
    "`play <query>` queue a search result, URL, or playlist.",
    "`pause` pause the current song.",
    "`resume` resume the paused song.",
    "`stop` stop playback and clear the queue.",
    "`skip` skip the current song or stop when the queue ends.",
    "`loop` cycle loop mode between off, song, and queue.",
    "`autoplay` toggle related-track autoplay.",
    "`volume <0-100>` read or change the player volume.",
  ],
  queue: [
    "`queue` show the current queue preview.",
    "`nowplaying` show the active track, requester, repeat mode, and volume.",
    "`shuffle` reorder the current queue.",
    "`ping` show the active music bot latency and bot id.",
  ],
  channel: [
    "`come` allocate an available bot into your voice channel.",
    "`leave` release the temporary bot from your voice channel and return it to its permanent channel.",
    "Voice-scoped commands only respond from the bot assigned to your current voice channel.",
    "Global commands elect the lowest-id online bot in the guild as the responder.",
  ],
};

const SYSTEM_COMMAND_GROUPS = {
  subscriptions: [
    "`/system subscription create` create a subscription container.",
    "`/system subscription delete` delete a subscription after confirmation.",
    "`/system subscription extend` add time to a subscription.",
    "`/system subscription reduce` subtract time from a subscription.",
    "`/system subscription freeze` pause time and stop bots.",
    "`/system subscription unfreeze` resume time and restart bots.",
    "`/system subscription cancel` cancel a subscription and stop bots.",
    "`/system subscription restore` restore cancelled or expired subscriptions.",
    "`/system subscription set-max-bots` change the capacity ceiling.",
    "`/system subscription transfer-owner` move ownership to another user.",
    "`/system subscription add-admin` add a subscription admin.",
    "`/system subscription remove-admin` remove a subscription admin.",
    "`/system subscription inspect` inspect a subscription and its admin list.",
  ],
  tokens: [
    "`/system token add` add a token through the secure modal.",
    "`/system token remove` delete an unassigned token from the pool.",
    "`/system token replace` replace a stored token secret.",
    "`/system token rotate` rotate a secret and restart the assigned bot.",
    "`/system token swap` swap token bindings between two tokens.",
    "`/system token reassign` force rebind a token to another bot.",
    "`/system token set-state` move a token into active, broken, or disabled state.",
    "`/system token revoke` permanently revoke a token.",
    "`/system token pool-health` inspect stock counts and integrity issues.",
    "`/system token inspect` inspect a single token row and binding.",
  ],
  bots: [
    "`/system bot inspect` inspect runtime state for one bot instance.",
    "`/system bot create` provision one or more bots into a subscription.",
    "`/system bot destroy` deprovision a bot and release its token.",
    "`/system bot start` start a bot instance.",
    "`/system bot stop` stop a bot instance.",
    "`/system bot restart` restart a bot instance.",
    "`/system bot force-kill` kill a runtime without normal guards.",
    "`/system bot move` move a bot into another subscription.",
    "`/system bot replace` replace a bot identity with another client id.",
    "`/system bot swap-identities` swap two bot identities in place.",
  ],
  profiles: [
    "`/system profile inspect` inspect the stored profile for a bot.",
    "`/system profile update` update any profile field.",
    "`/system profile clear` clear selected profile fields back to NULL.",
  ],
  licenses: [
    "`/system license create` create a code with duration, uses, max bots, note, and optional expiry.",
    "`/system license disable` disable a code without deleting it.",
    "`/system license delete` permanently delete a code after confirmation.",
    "`/system license usage` inspect redemption history for a code.",
    "`/system license inspect` inspect one license row.",
  ],
  observability: [
    "`/system audit recent` view recent audit activity.",
    "`/system notifications list` list recent notification rows.",
    "`/system notifications clear` clear notifications by type or globally.",
    "`/system system stats` show live subscription, bot, and token counters.",
    "`/system system validate` run integrity checks.",
    "`/system system reset` execute a guarded scoped reset after confirmation.",
    "`/interactionlogger` configure interaction logging channels and enablement.",
  ],
};

function truncate(text, maxLength) {
  const value = String(text ?? "");
  if (value.length <= maxLength) {
    return value;
  }

  return `${value.slice(0, maxLength - 1)}…`;
}

function formatStatus(status) {
  const normalized = String(status || "unknown")
    .replaceAll("_", " ")
    .trim();
  return normalized === "" ? "unknown" : normalized;
}

function formatDateTime(dateString) {
  const value = Date.parse(dateString || "");
  if (Number.isNaN(value)) {
    return "unknown";
  }

  const unix = Math.floor(value / 1000);
  return `<t:${unix}:F> (<t:${unix}:R>)`;
}

function formatOptionalChannel(channelId) {
  return channelId ? `<#${channelId}>` : "`none`";
}

function toOption({ label, description, value, emoji }) {
  return {
    label: truncate(label, 100),
    description: truncate(description, 100),
    value: truncate(value, 100),
    emoji,
  };
}

function buildTextChunks(sections = [], maxLength = 3500) {
  const normalizedSections = sections
    .map((section) => String(section ?? "").trim())
    .filter(Boolean);
  if (normalizedSections.length === 0) {
    return [];
  }

  const chunks = [];
  let currentChunk = "";

  for (const section of normalizedSections) {
    const nextChunk = currentChunk ? `${currentChunk}\n\n${section}` : section;

    if (nextChunk.length <= maxLength) {
      currentChunk = nextChunk;
      continue;
    }

    if (currentChunk) {
      chunks.push(currentChunk);
    }

    if (section.length <= maxLength) {
      currentChunk = section;
      continue;
    }

    for (let index = 0; index < section.length; index += maxLength) {
      chunks.push(section.slice(index, index + maxLength));
    }
    currentChunk = "";
  }

  if (currentChunk) {
    chunks.push(currentChunk);
  }

  return chunks;
}

function buildNode({
  state,
  title,
  body,
  color = Colors.Blurple,
  options = [],
  backState = "home",
  breadcrumbs = ["Help"],
  placeholder = "Choose a section",
}) {
  return {
    state,
    title,
    body: Array.isArray(body) ? body : [body],
    color,
    options,
    backState,
    breadcrumbs,
    placeholder,
  };
}

function flattenManagedBots(subscriptions = []) {
  return subscriptions.flatMap((subscription) =>
    (subscription.bots || []).map((bot) => ({
      botId: bot.bot_id || bot.botId,
      subscription,
    })),
  );
}

class HelpService {
  constructor(mainController) {
    this.mainController = mainController;
  }

  async initialize() {
    logger.info("Initializing Help Service...", "HelpService");
    logger.success("Help Service initialized", "HelpService");
  }

  async showRoot(interaction) {
    return this._render(interaction, "home");
  }

  async navigate(interaction, state) {
    return this._render(interaction, state, { update: true });
  }

  async _render(interaction, state, { update = false } = {}) {
    if (update) {
      await interaction.deferUpdate();
    } else if (!interaction.deferred && !interaction.replied) {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    }

    const context = await this._buildContext(interaction);
    const node = await this._resolveNode(state, context);
    const payload = this._buildPayload(node);
    return interaction.editReply(payload);
  }

  async _buildContext(interaction) {
    const userId = interaction.user.id;
    const baseActor =
      await this.mainController.authorizationService.resolveInteractionActor(
        interaction,
      );
    const subscriptions =
      await this.mainController.subscriptionManager.getUserSubscriptions(
        userId,
      );
    const ownedSubscriptions = subscriptions.filter(
      (subscription) =>
        String(subscription.owner_id || subscription.ownerId) ===
        String(userId),
    );
    const adminSubscriptions = subscriptions.filter(
      (subscription) =>
        String(subscription.owner_id || subscription.ownerId) !==
        String(userId),
    );

    return {
      interaction,
      userId,
      baseActor,
      subscriptions,
      ownedSubscriptions,
      adminSubscriptions,
      accessibleBots: flattenManagedBots(subscriptions),
    };
  }

  async _resolveNode(state, context) {
    const normalizedState = String(state || "home").trim() || "home";

    if (normalizedState === "home") {
      return this._buildHomeNode(context);
    }

    if (normalizedState.startsWith("section:")) {
      return this._buildSectionNode(
        normalizedState.replace("section:", ""),
        context,
      );
    }

    if (normalizedState === "subscriptions:mine") {
      return this._buildMySubscriptionsNode(context);
    }

    if (normalizedState.startsWith("subscription:")) {
      return this._buildSubscriptionNode(normalizedState, context);
    }

    if (normalizedState === "bots:managed") {
      return this._buildManagedBotsNode(context);
    }

    if (normalizedState.startsWith("bot:")) {
      return this._buildBotNode(normalizedState, context);
    }

    if (normalizedState === "administrators:managed") {
      return this._buildManagedAdminSubscriptionsNode(context);
    }

    if (normalizedState.startsWith("topic:")) {
      return this._buildTopicNode(normalizedState, context);
    }

    return buildNode({
      state: normalizedState,
      title: "Help Not Found",
      color: Colors.Red,
      backState: "home",
      body: [
        "That help path does not exist anymore. The message may be stale after a restart or a code update.",
        "Use Home to reopen the live help tree.",
      ],
    });
  }

  _buildPayload(node) {
    const container = new ContainerBuilder()
      .setAccentColor(node.color)
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(`## ${node.title}`),
        new TextDisplayBuilder().setContent(
          `**Path:** ${node.breadcrumbs.join(" → ")}`,
        ),
      );

    for (const section of buildTextChunks(node.body)) {
      container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(section),
      );
    }

    if (Array.isArray(node.options) && node.options.length > 0) {
      container
        .addSeparatorComponents(new SeparatorBuilder())
        .addActionRowComponents(
          new ActionRowBuilder().addComponents(
            new StringSelectMenuBuilder()
              .setCustomId("help_select")
              .setPlaceholder(node.placeholder || "Choose a section")
              .addOptions(node.options.map((option) => toOption(option))),
          ),
        );
    }

    const navRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`help_back|${node.backState || "home"}`)
        .setLabel("Back")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(!node.backState || node.state === "home"),
      new ButtonBuilder()
        .setCustomId("help_home")
        .setLabel("Home")
        .setStyle(ButtonStyle.Primary)
        .setDisabled(node.state === "home"),
      new ButtonBuilder()
        .setCustomId(`help_refresh|${node.state}`)
        .setLabel("Refresh")
        .setStyle(ButtonStyle.Secondary),
    );

    container.addActionRowComponents(navRow);

    return {
      components: [container],
      flags: MessageFlags.IsComponentsV2,
    };
  }

  async _buildHomeNode(context) {
    const {
      baseActor,
      ownedSubscriptions,
      adminSubscriptions,
      accessibleBots,
    } = context;
    const body = [
      `**Current user:** <@${context.userId}>`,
      `**System owner:** ${baseActor.isSystemOwner ? "`yes`" : "`no`"}\n` +
        `**Owned subscriptions:** \`${ownedSubscriptions.length}\`\n` +
        `**Admin subscriptions:** \`${adminSubscriptions.length}\`\n` +
        `**Accessible bots:** \`${accessibleBots.length}\``,
      baseActor.isSystemOwner
        ? await this._buildOwnerLiveSummary()
        : "Choose a section to inspect the exact commands, role limits, live subscriptions, and bot drill-downs available in this system.",
    ];

    return buildNode({
      state: "home",
      title: "System Help",
      color: Colors.Blurple,
      body,
      options: ROOT_OPTIONS,
      backState: null,
      breadcrumbs: ["Help"],
      placeholder: "Open a system section",
    });
  }

  async _buildOwnerLiveSummary() {
    const stats = await this.mainController.systemControlService.getLiveStats();
    return (
      "**Live system snapshot**\n" +
      `Subscriptions: active \`${stats.subscriptions.active}\`, expired \`${stats.subscriptions.expired}\`\n` +
      `Bots: tracked \`${stats.bots.total}\`, online \`${stats.bots.online}\`, offline \`${stats.bots.offline}\`\n` +
      `Tokens: total \`${stats.tokens.stock.total}\`, available \`${stats.tokens.stock.available}\`, assigned \`${stats.tokens.stock.used}\``
    );
  }

  _buildSectionNode(sectionId, context) {
    switch (sectionId) {
      case "subscriptions":
        return this._buildSubscriptionsSectionNode(context);
      case "tokens":
        return this._buildTokensSectionNode(context);
      case "bots":
        return this._buildBotsSectionNode(context);
      case "users":
        return this._buildUsersSectionNode(context);
      case "administrators":
        return this._buildAdministratorsSectionNode(context);
      case "system-owners":
        return this._buildSystemOwnersSectionNode(context);
      default:
        return buildNode({
          state: `section:${sectionId}`,
          title: "Unknown Help Section",
          color: Colors.Red,
          body: "That section does not exist.",
          backState: "home",
          breadcrumbs: ["Help"],
        });
    }
  }

  _buildSubscriptionsSectionNode(context) {
    return buildNode({
      state: "section:subscriptions",
      title: "Subscriptions",
      color: Colors.Green,
      breadcrumbs: ["Help", "Subscriptions"],
      backState: "home",
      body: [
        "Subscriptions are the lifecycle containers that bind owner, guild, prefix, expiry, admin list, and bot capacity together.",
        `You currently own \`${context.ownedSubscriptions.length}\` subscription(s) and administer \`${context.adminSubscriptions.length}\` additional subscription(s).`,
      ],
      options: [
        {
          label: "Subscription model",
          description:
            "What a subscription stores and how it drives the system.",
          value: "topic:subscriptions:overview",
          emoji: "🧭",
        },
        {
          label: "My subscriptions",
          description:
            "Inspect your live subscriptions and drill into their bots.",
          value: "subscriptions:mine",
          emoji: "📋",
        },
        {
          label: "Status and enforcement",
          description:
            "Active, frozen, cancelled, expired, and runtime effects.",
          value: "topic:subscriptions:status",
          emoji: "⏱️",
        },
        {
          label: "Ownership and admins",
          description: "Owner role, admin role, and permission boundaries.",
          value: "topic:subscriptions:roles",
          emoji: "🛡️",
        },
        {
          label: "Capacity and scaling",
          description: "How max_bots, bot provisioning, and scaling work.",
          value: "topic:subscriptions:capacity",
          emoji: "📈",
        },
      ],
      placeholder: "Open a subscription help branch",
    });
  }

  _buildTokensSectionNode(context) {
    return buildNode({
      state: "section:tokens",
      title: "Tokens",
      color: Colors.Orange,
      breadcrumbs: ["Help", "Tokens"],
      backState: "home",
      body: [
        "Tokens back each bot identity and are stored encrypted at rest. The token pool is a system-owner surface even though token bindings affect subscription bots.",
        context.baseActor.isSystemOwner
          ? "You have system-owner access, so this section can show live pool health in addition to lifecycle rules."
          : "You do not have system-owner access. This section still documents the token model, but live pool control is restricted.",
      ],
      options: [
        {
          label: "Token model",
          description:
            "How tokens map to bots, subscriptions, and encrypted storage.",
          value: "topic:tokens:overview",
          emoji: "🧱",
        },
        {
          label: "Token states",
          description: "Available, assigned, broken, disabled, and revoked.",
          value: "topic:tokens:states",
          emoji: "🚦",
        },
        {
          label: "Lifecycle",
          description:
            "Add, validate, assign, rotate, reassign, swap, and revoke.",
          value: "topic:tokens:lifecycle",
          emoji: "🔄",
        },
        {
          label: "Pool health",
          description:
            "Live stock counts and integrity issues for system owners.",
          value: "topic:tokens:health",
          emoji: "🩺",
        },
        {
          label: "Owner controls",
          description: "Every /system token command and what it is for.",
          value: "topic:tokens:controls",
          emoji: "👑",
        },
      ],
      placeholder: "Open a token topic",
    });
  }

  _buildBotsSectionNode(context) {
    return buildNode({
      state: "section:bots",
      title: "Bots",
      color: Colors.Blurple,
      breadcrumbs: ["Help", "Bots"],
      backState: "home",
      body: [
        "Bots are the runtime workers attached to subscriptions. They carry the Discord identity, profile, token binding, and voice-channel routing behavior.",
        `You currently have access to \`${context.accessibleBots.length}\` bot instance(s) through your subscriptions.`,
      ],
      options: [
        {
          label: "Runtime model",
          description: "How multi-bot routing and leader election work.",
          value: "topic:bots:runtime",
          emoji: "⚙️",
        },
        {
          label: "My manageable bots",
          description: "Select a live bot you can inspect through help.",
          value: "bots:managed",
          emoji: "🎛️",
        },
        {
          label: "Dashboard controls",
          description:
            "Bot actions exposed through /dashboard and its buttons.",
          value: "topic:bots:dashboard",
          emoji: "🧰",
        },
        {
          label: "Routing behavior",
          description:
            "Permanent channels, temporary channels, and channel affinity.",
          value: "topic:bots:routing",
          emoji: "🧭",
        },
      ],
      placeholder: "Open a bot topic",
    });
  }

  _buildUsersSectionNode() {
    return buildNode({
      state: "section:users",
      title: "Users",
      color: Colors.Blurple,
      breadcrumbs: ["Help", "Users"],
      backState: "home",
      body: [
        "This branch covers the public surface: no-role access, slash commands, redeem flow, and music-bot message commands.",
        "Use this when you want the practical command surface for end users rather than the operator or owner views.",
      ],
      options: [
        {
          label: "Guest and no-role access",
          description:
            "What someone can and cannot do without any special role.",
          value: "topic:users:guest",
          emoji: "🚪",
        },
        {
          label: "Public slash commands",
          description: "Controller slash commands available outside /system.",
          value: "topic:users:slash",
          emoji: "💬",
        },
        {
          label: "Redeem flow",
          description: "How /redeem and /redeem-history work for users.",
          value: "topic:users:redeem",
          emoji: "🎫",
        },
        {
          label: "Music commands",
          description: "Open playback, queue, and channel command groups.",
          value: "topic:users:music",
          emoji: "🎵",
        },
        {
          label: "Voice routing behavior",
          description:
            "How bots decide which one answers in each guild or channel.",
          value: "topic:users:routing",
          emoji: "📡",
        },
      ],
      placeholder: "Open a user help topic",
    });
  }

  _buildAdministratorsSectionNode(context) {
    return buildNode({
      state: "section:administrators",
      title: "Administrators",
      color: Colors.Orange,
      breadcrumbs: ["Help", "Administrators"],
      backState: "home",
      body: [
        "Subscription administrators are not system owners. They are delegated operators on specific subscriptions.",
        `You currently administer \`${context.adminSubscriptions.length}\` subscription(s) that you do not own.`,
      ],
      options: [
        {
          label: "Role overview",
          description: "What a subscription admin is meant to do.",
          value: "topic:administrators:overview",
          emoji: "🛡️",
        },
        {
          label: "Managed subscriptions",
          description: "Inspect subscriptions where you are an admin.",
          value: "administrators:managed",
          emoji: "📋",
        },
        {
          label: "Allowed actions",
          description: "What subscription admins can operate today.",
          value: "topic:administrators:actions",
          emoji: "✅",
        },
        {
          label: "Restrictions",
          description: "Actions reserved for owners or system owners.",
          value: "topic:administrators:limits",
          emoji: "⛔",
        },
      ],
      placeholder: "Open an administrator topic",
    });
  }

  _buildSystemOwnersSectionNode(context) {
    return buildNode({
      state: "section:system-owners",
      title: "System Owners",
      color: Colors.Gold,
      breadcrumbs: ["Help", "System Owners"],
      backState: "home",
      body: [
        "System owners hold the absolute control surface. They can operate `/system`, inspect or mutate every subscription, and manage the token pool and reset tooling.",
        context.baseActor.isSystemOwner
          ? "Your current actor has system-owner capability."
          : "Your current actor does not have system-owner capability, but the full owner surface is documented here.",
      ],
      options: [
        {
          label: "Live owner overview",
          description: "Current live stats and the owner role boundary.",
          value: "topic:system-owners:overview",
          emoji: "📊",
        },
        {
          label: "Subscription controls",
          description: "Every /system subscription command.",
          value: "topic:system-owners:subscriptions",
          emoji: "📦",
        },
        {
          label: "Token controls",
          description: "Every /system token command.",
          value: "topic:system-owners:tokens",
          emoji: "🔑",
        },
        {
          label: "Bot controls",
          description: "Every /system bot command.",
          value: "topic:system-owners:bots",
          emoji: "🤖",
        },
        {
          label: "Profile and licenses",
          description: "Profile management and license-code control.",
          value: "topic:system-owners:profiles-licenses",
          emoji: "🧬",
        },
        {
          label: "Observability and resets",
          description: "Audit, notifications, validation, resets, and logging.",
          value: "topic:system-owners:observability",
          emoji: "🧪",
        },
      ],
      placeholder: "Open a system-owner topic",
    });
  }

  _buildMySubscriptionsNode(context) {
    const visibleSubscriptions = context.subscriptions.slice(0, 25);
    const additionalCount = Math.max(0, context.subscriptions.length - 25);
    const body = [];

    if (context.subscriptions.length === 0) {
      body.push(
        "You do not currently own or administer any subscription. Use `/redeem` to create one, or have the subscription owner add you as an admin.",
      );
    } else {
      body.push(
        `Select a subscription to inspect its live details, bot list, permission model, and available actions.${additionalCount > 0 ? ` Only the first ${visibleSubscriptions.length} are shown here.` : ""}`,
      );
    }

    return buildNode({
      state: "subscriptions:mine",
      title: "My Subscriptions",
      color: Colors.Green,
      breadcrumbs: ["Help", "Subscriptions", "My Subscriptions"],
      backState: "section:subscriptions",
      body,
      options: visibleSubscriptions.map((subscription) => {
        const botCount = (subscription.bots || []).length;
        const role =
          String(subscription.owner_id || subscription.ownerId) ===
          String(context.userId)
            ? "owner"
            : "admin";
        return {
          label: truncate(subscription.id, 100),
          description: `${role} | ${formatStatus(subscription.status)} | bots ${botCount}/${subscription.max_bots ?? subscription.maxBots ?? 1}`,
          value: `subscription:${subscription.id}`,
          emoji: role === "owner" ? "👤" : "🛡️",
        };
      }),
      placeholder:
        context.subscriptions.length === 0
          ? "No subscriptions available"
          : "Select a subscription",
    });
  }

  async _buildSubscriptionNode(state, context) {
    const [, subscriptionId, view = "hub"] = state.split(":");
    const subscription =
      await this.mainController.subscriptionManager.getSubscription(
        subscriptionId,
      );
    if (!subscription) {
      return buildNode({
        state,
        title: "Subscription Not Found",
        color: Colors.Red,
        breadcrumbs: ["Help", "Subscriptions"],
        backState: "subscriptions:mine",
        body: "That subscription no longer exists or is no longer visible to your actor.",
      });
    }

    const actor =
      await this.mainController.authorizationService.resolveActorContext({
        userId: context.userId,
        subscriptionId: subscription.id,
      });
    const role = actor.isSystemOwner
      ? actor.subscriptionRole
        ? `system owner + ${actor.subscriptionRole}`
        : "system owner"
      : actor.subscriptionRole || "viewer";
    const botCount = (subscription.bots || []).length;
    const maxBots = subscription.max_bots ?? subscription.maxBots ?? 1;
    const adminRows =
      this.mainController.subscriptionManager.subscriptionRepository.listAdmins(
        subscription.id,
      );

    if (view === "hub") {
      return buildNode({
        state,
        title: `Subscription ${subscription.id}`,
        color: Colors.Green,
        breadcrumbs: [
          "Help",
          "Subscriptions",
          "My Subscriptions",
          subscription.id,
        ],
        backState: "subscriptions:mine",
        body: [
          `**Your role:** \`${role}\`\n` +
            `**Status:** \`${formatStatus(subscription.status)}\`\n` +
            `**Owner:** <@${subscription.owner_id || subscription.ownerId}>\n` +
            `**Guild:** \`${subscription.server_id || subscription.serverId}\`\n` +
            `**Prefix:** \`${subscription.prefix || ""}\`\n` +
            `**Expiry:** ${formatDateTime(
              subscription.end_date || subscription.endDate,
            )}\n` +
            `**Bots:** \`${botCount}/${maxBots}\`\n` +
            `**Admins:** \`${adminRows.length}\``,
        ],
        options: [
          {
            label: "Overview",
            description:
              "Stored fields, state, and live summary for this subscription.",
            value: `subscription:${subscription.id}:overview`,
            emoji: "ℹ️",
          },
          {
            label: "Bot list",
            description: "Inspect every bot attached to this subscription.",
            value: `subscription:${subscription.id}:bots`,
            emoji: "🤖",
          },
          {
            label: "Actions",
            description:
              "See the commands and dashboard actions available on this subscription.",
            value: `subscription:${subscription.id}:actions`,
            emoji: "🧰",
          },
          {
            label: "Admins",
            description:
              "Inspect owner and admin membership for this subscription.",
            value: `subscription:${subscription.id}:admins`,
            emoji: "🛡️",
          },
        ],
        placeholder: "Open a subscription drill-down",
      });
    }

    if (view === "overview") {
      const botsText =
        botCount === 0
          ? "No bots are attached."
          : subscription.bots
              .map((bot) => `• \`${bot.bot_id || bot.botId}\``)
              .join("\n");
      return buildNode({
        state,
        title: `Subscription Overview`,
        color: Colors.Green,
        breadcrumbs: [
          "Help",
          "Subscriptions",
          "My Subscriptions",
          subscription.id,
          "Overview",
        ],
        backState: `subscription:${subscription.id}`,
        body: [
          `This subscription currently stores the owner, home guild, prefix, expiry, capacity, freeze state, and admin membership for every attached bot.`,
          `**Id:** \`${subscription.id}\`\n` +
            `**Owner:** <@${subscription.owner_id || subscription.ownerId}>\n` +
            `**Guild:** \`${subscription.server_id || subscription.serverId}\`\n` +
            `**Status:** \`${formatStatus(subscription.status)}\`\n` +
            `**Starts:** ${formatDateTime(
              subscription.start_date || subscription.startDate,
            )}\n` +
            `**Ends:** ${formatDateTime(
              subscription.end_date || subscription.endDate,
            )}\n` +
            `**Prefix:** \`${subscription.prefix || ""}\`\n` +
            `**Max bots:** \`${maxBots}\`\n` +
            `**Freeze used:** \`${subscription.freeze_used || subscription.freezeUsed || 0}\``,
          `**Attached bots**\n${botsText}`,
        ],
      });
    }

    if (view === "bots") {
      const bots = subscription.bots || [];
      return buildNode({
        state,
        title: "Subscription Bots",
        color: Colors.Green,
        breadcrumbs: [
          "Help",
          "Subscriptions",
          "My Subscriptions",
          subscription.id,
          "Bots",
        ],
        backState: `subscription:${subscription.id}`,
        body: [
          bots.length === 0
            ? "This subscription does not currently have any attached bot instances."
            : "Select a bot to inspect its runtime, controls, profile, and routing behavior.",
        ],
        options: bots.slice(0, 25).map((bot) => ({
          label: truncate(bot.bot_id || bot.botId, 100),
          description: `slot ${bot.slot_index || 1} | ${formatStatus(
            bot.desired_state || "running",
          )}`,
          value: `bot:${bot.bot_id || bot.botId}`,
          emoji: "🎵",
        })),
        placeholder:
          bots.length === 0 ? "No bots attached" : "Select a bot instance",
      });
    }

    if (view === "actions") {
      const canManageSubscription =
        this.mainController.authorizationService.hasCapability(
          actor,
          CAPABILITIES.SUBSCRIPTION_MANAGE,
        );
      const canOperateBots =
        this.mainController.authorizationService.hasCapability(
          actor,
          CAPABILITIES.SUBSCRIPTION_BOT_OPERATE,
        );
      const canManageProfiles =
        this.mainController.authorizationService.hasCapability(
          actor,
          CAPABILITIES.SUBSCRIPTION_PROFILE_MANAGE,
        );

      return buildNode({
        state,
        title: "Subscription Actions",
        color: Colors.Green,
        breadcrumbs: [
          "Help",
          "Subscriptions",
          "My Subscriptions",
          subscription.id,
          "Actions",
        ],
        backState: `subscription:${subscription.id}`,
        body: [
          `**Current actor:** \`${role}\``,
          `**Dashboard and public surface**\n` +
            `${canOperateBots ? "You can use `/dashboard` to start, stop, restart, and inspect attached bots." : "You do not have bot-operation permission on this subscription."}\n` +
            `${canManageProfiles ? "You can use dashboard buttons to edit bot profile and bot settings." : "Profile editing is not available to your current actor."}\n` +
            `${canManageSubscription ? "You can use dashboard controls to freeze or unfreeze the subscription and scale bots within the existing capacity." : "Subscription mutation buttons are not available to your current actor."}\n` +
            "Any owner or admin with a valid code can use `/redeem` and choose extend mode to add time to this subscription.",
          `**System-owner surface**\n` +
            "System owners can use `/system subscription inspect|extend|reduce|freeze|unfreeze|cancel|restore|set-max-bots|transfer-owner|add-admin|remove-admin|delete`.\n" +
            "System owners can also use `/system bot create|destroy|move|replace|swap-identities` for attached bots.",
        ],
      });
    }

    if (view === "admins") {
      const adminText =
        adminRows.length === 0
          ? "No subscription admins are listed."
          : adminRows.map((row) => `• <@${row.user_id}>`).join("\n");

      return buildNode({
        state,
        title: "Subscription Membership",
        color: Colors.Green,
        breadcrumbs: [
          "Help",
          "Subscriptions",
          "My Subscriptions",
          subscription.id,
          "Admins",
        ],
        backState: `subscription:${subscription.id}`,
        body: [
          `**Owner:** <@${subscription.owner_id || subscription.ownerId}>`,
          `**Admins**\n${adminText}`,
          "Subscription admins can operate bots and manage subscription runtime through the dashboard, but token controls and full system mutation stay on the system-owner surface.",
        ],
      });
    }

    return buildNode({
      state,
      title: "Subscription Help Not Found",
      color: Colors.Red,
      breadcrumbs: ["Help", "Subscriptions", subscription.id],
      backState: `subscription:${subscription.id}`,
      body: "That subscription view does not exist.",
    });
  }

  _buildManagedBotsNode(context) {
    const managedBots = context.accessibleBots.slice(0, 25);
    return buildNode({
      state: "bots:managed",
      title: "My Manageable Bots",
      color: Colors.Blurple,
      breadcrumbs: ["Help", "Bots", "My Manageable Bots"],
      backState: "section:bots",
      body: [
        managedBots.length === 0
          ? "You do not currently have any accessible bot instances through owned or administered subscriptions."
          : "Select a bot to inspect its current live information, controls, profile, and routing behavior.",
      ],
      options: managedBots.map(({ botId, subscription }) => ({
        label: truncate(botId, 100),
        description: `${formatStatus(subscription.status)} | sub ${truncate(
          subscription.id,
          42,
        )}`,
        value: `bot:${botId}`,
        emoji: "🎵",
      })),
      placeholder:
        managedBots.length === 0 ? "No accessible bots" : "Select a bot",
    });
  }

  async _buildBotNode(state, context) {
    const [, botId, view = "hub"] = state.split(":");
    const inspection = await this.mainController.botControlService
      .inspectBot(botId)
      .catch(() => null);
    if (!inspection?.subscription) {
      return buildNode({
        state,
        title: "Bot Not Found",
        color: Colors.Red,
        breadcrumbs: ["Help", "Bots"],
        backState: "bots:managed",
        body: "That bot no longer exists or is not attached to a visible subscription.",
      });
    }

    const subscription = inspection.subscription;
    const actor =
      await this.mainController.authorizationService.resolveActorContext({
        userId: context.userId,
        subscriptionId: subscription.id,
      });
    const profile = inspection.runtimeConfig?.profile || {};
    const backState = `subscription:${subscription.id}:bots`;

    if (view === "hub") {
      return buildNode({
        state,
        title: `Bot ${botId}`,
        color: Colors.Blurple,
        breadcrumbs: ["Help", "Subscriptions", subscription.id, "Bots", botId],
        backState,
        body: [
          `**Running:** \`${inspection.running ? "yes" : "no"}\`\n` +
            `**Startup error:** ${inspection.startupError || "None"}\n` +
            `**Subscription:** \`${subscription.id}\`\n` +
            `**Status:** \`${formatStatus(subscription.status)}\`\n` +
            `**Owner:** <@${subscription.owner_id || subscription.ownerId}>\n` +
            `**Profile name:** ${profile.name || "None"}\n` +
            `**Permanent channel:** ${formatOptionalChannel(
              profile.permChannelId,
            )}\n` +
            `**Temporary channel:** ${formatOptionalChannel(
              profile.tempChannelId,
            )}`,
        ],
        options: [
          {
            label: "Overview",
            description:
              "Live bot inspection and subscription attachment details.",
            value: `bot:${botId}:overview`,
            emoji: "ℹ️",
          },
          {
            label: "Controls",
            description:
              "User, dashboard, and system-owner controls for this bot.",
            value: `bot:${botId}:controls`,
            emoji: "🎛️",
          },
          {
            label: "Profile",
            description: "Stored profile fields and what they do at runtime.",
            value: `bot:${botId}:profile`,
            emoji: "🧬",
          },
          {
            label: "Routing",
            description:
              "Permanent channel, temp channel, and voice allocation behavior.",
            value: `bot:${botId}:routing`,
            emoji: "🧭",
          },
        ],
        placeholder: "Open a bot help branch",
      });
    }

    if (view === "overview") {
      return buildNode({
        state,
        title: "Bot Overview",
        color: Colors.Blurple,
        breadcrumbs: [
          "Help",
          "Subscriptions",
          subscription.id,
          "Bots",
          botId,
          "Overview",
        ],
        backState: `bot:${botId}`,
        body: [
          `**Bot id:** \`${botId}\`\n` +
            `**Running:** \`${inspection.running ? "yes" : "no"}\`\n` +
            `**Startup error:** ${inspection.startupError || "None"}\n` +
            `**Subscription:** \`${subscription.id}\`\n` +
            `**Guild:** \`${subscription.server_id || subscription.serverId}\`\n` +
            `**Status:** \`${formatStatus(subscription.status)}\`\n` +
            `**Prefix:** \`${subscription.prefix || ""}\`\n` +
            `**Expiry:** ${formatDateTime(
              subscription.end_date || subscription.endDate,
            )}`,
          actor.isSystemOwner
            ? `**Token binding**\nClient id: \`${inspection.token?.client_id || "unbound"}\`\nState: \`${inspection.token?.status || "none"}\``
            : "Token binding is hidden outside the system-owner surface.",
        ],
      });
    }

    if (view === "controls") {
      const canOperate = this.mainController.authorizationService.hasCapability(
        actor,
        CAPABILITIES.SUBSCRIPTION_BOT_OPERATE,
      );
      const canManageProfiles =
        this.mainController.authorizationService.hasCapability(
          actor,
          CAPABILITIES.SUBSCRIPTION_PROFILE_MANAGE,
        );
      const canManageSubscription =
        this.mainController.authorizationService.hasCapability(
          actor,
          CAPABILITIES.SUBSCRIPTION_MANAGE,
        );

      return buildNode({
        state,
        title: "Bot Controls",
        color: Colors.Blurple,
        breadcrumbs: [
          "Help",
          "Subscriptions",
          subscription.id,
          "Bots",
          botId,
          "Controls",
        ],
        backState: `bot:${botId}`,
        body: [
          `**Music-user controls**\nUsers in the correct voice channel can drive this bot with the message commands documented under Users → Music commands.`,
          `**Dashboard controls**\n` +
            `${canOperate ? "You can use `/dashboard` to start, stop, and restart this bot." : "You do not currently have dashboard operation permission for this bot."}\n` +
            `${canManageProfiles ? "You can edit this bot profile and settings through the dashboard buttons." : "You cannot edit this bot profile or settings with the current actor."}\n` +
            `${canManageSubscription ? "You can use dashboard subscription actions to freeze or unfreeze the parent subscription and add or remove bot slots when capacity allows." : "Subscription mutation buttons are not available to your current actor."}`,
          `**System-owner controls**\n` +
            "System owners can use `/system bot inspect|start|stop|restart|force-kill|move|replace|swap-identities|destroy`.\n" +
            "System owners can use `/system profile update|clear` and `/system token reassign|replace|rotate` when token-level intervention is needed.",
        ],
      });
    }

    if (view === "profile") {
      return buildNode({
        state,
        title: "Bot Profile",
        color: Colors.Blurple,
        breadcrumbs: [
          "Help",
          "Subscriptions",
          subscription.id,
          "Bots",
          botId,
          "Profile",
        ],
        backState: `bot:${botId}`,
        body: [
          `**Display name:** ${profile.name || "None"}\n` +
            `**Avatar URL:** ${profile.avatarUrl || "None"}\n` +
            `**Banner URL:** ${profile.bannerUrl || "None"}\n` +
            `**Status text:** ${profile.statusText || "None"}\n` +
            `**Activity text:** ${profile.activity || "None"}\n` +
            `**Permanent voice channel:** ${formatOptionalChannel(
              profile.permChannelId,
            )}\n` +
            `**Temporary voice channel:** ${formatOptionalChannel(
              profile.tempChannelId,
            )}\n` +
            `**Control panel image:** ${
              profile.controlPanelImageUrl || "None"
            }`,
          "Profile fields control how the bot appears in Discord and where it attempts to stay parked when no temporary voice assignment is active.",
        ],
      });
    }

    if (view === "routing") {
      return buildNode({
        state,
        title: "Bot Routing",
        color: Colors.Blurple,
        breadcrumbs: [
          "Help",
          "Subscriptions",
          subscription.id,
          "Bots",
          botId,
          "Routing",
        ],
        backState: `bot:${botId}`,
        body: [
          `**Permanent channel:** ${formatOptionalChannel(
            profile.permChannelId,
          )}\n` +
            `**Temporary channel:** ${formatOptionalChannel(
              profile.tempChannelId,
            )}`,
          "Temporary channels override permanent channels while users are actively using the bot. When a temporary channel empties, the bot clears the temp assignment and returns to the permanent channel when one exists.",
          "Voice-scoped commands use channel affinity. Global commands use lowest-id online-bot election per guild so that only one bot responds.",
        ],
      });
    }

    return buildNode({
      state,
      title: "Bot Help Not Found",
      color: Colors.Red,
      breadcrumbs: ["Help", "Bots", botId],
      backState,
      body: "That bot view does not exist.",
    });
  }

  _buildManagedAdminSubscriptionsNode(context) {
    const adminOnly = context.adminSubscriptions.slice(0, 25);
    return buildNode({
      state: "administrators:managed",
      title: "Admin-Managed Subscriptions",
      color: Colors.Orange,
      breadcrumbs: ["Help", "Administrators", "Managed Subscriptions"],
      backState: "section:administrators",
      body: [
        adminOnly.length === 0
          ? "You are not currently listed as an admin on any subscription that you do not own."
          : "Select a subscription to inspect its live state from the administrator perspective.",
      ],
      options: adminOnly.map((subscription) => ({
        label: truncate(subscription.id, 100),
        description: `${formatStatus(subscription.status)} | bots ${
          (subscription.bots || []).length
        }/${subscription.max_bots ?? subscription.maxBots ?? 1}`,
        value: `subscription:${subscription.id}`,
        emoji: "🛡️",
      })),
      placeholder:
        adminOnly.length === 0
          ? "No admin-managed subscriptions"
          : "Select an admin-managed subscription",
    });
  }

  async _buildTopicNode(state, context) {
    switch (state) {
      case "topic:subscriptions:overview":
        return buildNode({
          state,
          title: "Subscription Model",
          color: Colors.Green,
          breadcrumbs: ["Help", "Subscriptions", "Subscription Model"],
          backState: "section:subscriptions",
          body: [
            "A subscription is the primary business container for the system. It stores the owner user id, home guild id, max bot capacity, prefix, start and end dates, cancellation and freeze markers, and the attached bot list.",
            "Bots, profiles, admins, notifications, audit events, and license redemptions all attach back to the subscription id. Subscription state gates whether bots can start and whether provisioning is allowed.",
          ],
        });
      case "topic:subscriptions:status":
        return buildNode({
          state,
          title: "Subscription Status And Enforcement",
          color: Colors.Green,
          breadcrumbs: ["Help", "Subscriptions", "Status And Enforcement"],
          backState: "section:subscriptions",
          body: [
            "`active` means bots may run and new provisioning is allowed within capacity.",
            "`suspended` means the freeze flow was used. Time is paused and bots should be stopped until unfreeze resumes the subscription.",
            "`cancelled` means the subscription was soft-cancelled. Bots are stopped and the history stays attached to the subscription id.",
            "`expired` means the end date is in the past. Bots are blocked from normal starts until a restore or redeem extension happens.",
          ],
        });
      case "topic:subscriptions:roles":
        return buildNode({
          state,
          title: "Ownership And Admin Roles",
          color: Colors.Green,
          breadcrumbs: ["Help", "Subscriptions", "Ownership And Admin Roles"],
          backState: "section:subscriptions",
          body: [
            "The owner is the business holder of the subscription. The owner is the main target for renewals, notices, and subscription-level accountability.",
            "Subscription admins are delegated operators on that subscription. They can operate bots and runtime controls exposed through the dashboard, but system-owner surfaces stay restricted.",
            "System owners bypass the per-subscription boundary and can inspect or mutate every subscription from `/system`.",
          ],
        });
      case "topic:subscriptions:capacity":
        return buildNode({
          state,
          title: "Capacity And Scaling",
          color: Colors.Green,
          breadcrumbs: ["Help", "Subscriptions", "Capacity And Scaling"],
          backState: "section:subscriptions",
          body: [
            "`max_bots` is the hard ceiling for how many bot instances may be attached to one subscription at the same time.",
            "Dashboard scaling uses the existing subscription capacity. System owners can change the ceiling with `/system subscription set-max-bots` and provision or destroy bots with `/system bot create` and `/system bot destroy`.",
            "License codes can also carry max-bot capacity. Create-flow redeem uses that capacity to size the subscription when it is first provisioned.",
          ],
        });
      case "topic:tokens:overview":
        return buildNode({
          state,
          title: "Token Model",
          color: Colors.Orange,
          breadcrumbs: ["Help", "Tokens", "Token Model"],
          backState: "section:tokens",
          body: [
            "Each Discord bot identity has one token row. In the relational model, the token row stores the encrypted secret payload and the bots table stores the binding from a bot instance to that token.",
            "Subscriptions do not store secrets. They only own bot instances. Token rows are pooled system resources that can be assigned, released, swapped, rotated, or revoked by system owners.",
          ],
        });
      case "topic:tokens:states":
        return buildNode({
          state,
          title: "Token States",
          color: Colors.Orange,
          breadcrumbs: ["Help", "Tokens", "Token States"],
          backState: "section:tokens",
          body: [
            "`available` means the token is healthy in stock and not assigned to a bot instance.",
            "`assigned` means a bot instance is bound to the token and should be using it at runtime.",
            "`broken` means validation or runtime checks identified the token as unhealthy.",
            "`disabled` means the token is intentionally parked out of service without full revocation.",
            "`revoked` means the token is permanently retired and should not be reused.",
          ],
        });
      case "topic:tokens:lifecycle":
        return buildNode({
          state,
          title: "Token Lifecycle",
          color: Colors.Orange,
          breadcrumbs: ["Help", "Tokens", "Token Lifecycle"],
          backState: "section:tokens",
          body: [
            "Tokens enter the pool through `/system token add`, which validates the secret and stores it encrypted. Provisioning binds available tokens to new bot instances when subscriptions scale up.",
            "Replace and rotate update the stored secret. Reassign and swap change which bot uses which token. Revoke and disable remove unhealthy or retired identities from normal scheduling.",
          ],
        });
      case "topic:tokens:health": {
        if (!context.baseActor.isSystemOwner) {
          return buildNode({
            state,
            title: "Token Pool Health",
            color: Colors.Orange,
            breadcrumbs: ["Help", "Tokens", "Pool Health"],
            backState: "section:tokens",
            body: [
              "Live token pool health is restricted to system owners.",
              "System owners can use `/system token pool-health` for stock counts, state counts, and integrity issues.",
            ],
          });
        }

        const health =
          await this.mainController.tokenLifecycleService.getPoolHealth();
        const stateCounts =
          health.stateCounts.length === 0
            ? "No token rows found."
            : health.stateCounts
                .map((row) => `• \`${row.status}\`: ${row.count}`)
                .join("\n");
        const integrity = health.integrity.ok
          ? "No integrity issues detected."
          : health.integrity.issues
              .map((issue) => `• \`${issue.type}\`: ${issue.count}`)
              .join("\n");
        return buildNode({
          state,
          title: "Token Pool Health",
          color: Colors.Orange,
          breadcrumbs: ["Help", "Tokens", "Pool Health"],
          backState: "section:tokens",
          body: [
            `**Stock**\n` +
              `Total: \`${health.stock.total}\`\n` +
              `Available: \`${health.stock.available}\`\n` +
              `Assigned: \`${health.stock.used}\``,
            `**State counts**\n${stateCounts}`,
            `**Integrity**\n${integrity}`,
          ],
        });
      }
      case "topic:tokens:controls":
        return buildNode({
          state,
          title: "System Owner Token Controls",
          color: Colors.Orange,
          breadcrumbs: ["Help", "Tokens", "Owner Controls"],
          backState: "section:tokens",
          body: [
            "Token control is a system-owner-only surface. These commands mutate secure credentials or their live bindings.",
            SYSTEM_COMMAND_GROUPS.tokens.join("\n"),
          ],
        });
      case "topic:bots:runtime":
        return buildNode({
          state,
          title: "Bot Runtime Model",
          color: Colors.Blurple,
          breadcrumbs: ["Help", "Bots", "Runtime Model"],
          backState: "section:bots",
          body: [
            "The main controller runs one local subcontroller inside the same process. That subcontroller hosts multiple music bot instances.",
            "Each bot instance binds a Discord identity, token, profile, and subscription assignment. Guild-wide global commands elect the lowest-id online bot. Voice-scoped commands use channel affinity so that one bot owns one channel at a time.",
          ],
        });
      case "topic:bots:dashboard":
        return buildNode({
          state,
          title: "Dashboard Controls",
          color: Colors.Blurple,
          breadcrumbs: ["Help", "Bots", "Dashboard Controls"],
          backState: "section:bots",
          body: [
            "The dashboard is the operational user surface. It lists accessible bots and subscriptions for the current actor.",
            "From the dashboard, owners and admins can inspect bots, start or stop them, restart them, edit profile fields, edit settings, freeze or unfreeze the subscription, and scale bot slots within the current capacity.",
          ],
        });
      case "topic:bots:routing":
        return buildNode({
          state,
          title: "Bot Routing",
          color: Colors.Blurple,
          breadcrumbs: ["Help", "Bots", "Routing"],
          backState: "section:bots",
          body: [
            "Permanent voice channels are the parking targets stored on the bot profile. Temporary voice channels are assigned when users pull a free bot into a live voice session.",
            "When a temporary channel empties, the bot clears the temporary assignment, stops playback, and returns to the permanent channel if one is configured.",
            "If multiple bots exist in one guild, channel affinity decides voice commands and lowest-id election decides global commands.",
          ],
        });
      case "topic:users:guest":
        return buildNode({
          state,
          title: "Guest And No-Role Access",
          color: Colors.Blurple,
          breadcrumbs: ["Help", "Users", "Guest And No-Role Access"],
          backState: "section:users",
          body: [
            "A user with no subscription link and no elevated role cannot access `/system`, token controls, subscription membership management, or owner-only dashboard actions.",
            "That user can still open `/help`, redeem a valid code with `/redeem`, inspect their redemption history with `/redeem-history`, and use music message commands in guilds where a bot is deployed and the channel-routing rules allow it.",
          ],
        });
      case "topic:users:slash":
        return buildNode({
          state,
          title: "Public Slash Commands",
          color: Colors.Blurple,
          breadcrumbs: ["Help", "Users", "Public Slash Commands"],
          backState: "section:users",
          body: [
            "`/help` open this interactive help tree.",
            "`/dashboard` open the Discord-based bot dashboard for the current actor.",
            "`/redeem` redeem a license code to create or extend a subscription.",
            "`/redeem-history` show license usage history for the current user.",
            "`/ping` check the main controller latency.",
          ],
        });
      case "topic:users:redeem":
        return buildNode({
          state,
          title: "Redeem Flow",
          color: Colors.Blurple,
          breadcrumbs: ["Help", "Users", "Redeem Flow"],
          backState: "section:users",
          body: [
            "Use `/redeem` with a valid code. The flow then branches into create mode or extend mode.",
            "Create mode provisions a new subscription container, sizes it with the license capacity, assigns tokens from stock, creates bot profiles, and starts the attached bot instances.",
            "Extend mode attaches the redemption to an existing visible subscription and increases its remaining time. The history for each redemption is visible through `/redeem-history`.",
          ],
        });
      case "topic:users:music":
        return buildNode({
          state,
          title: "Music Commands",
          color: Colors.Blurple,
          breadcrumbs: ["Help", "Users", "Music Commands"],
          backState: "section:users",
          body: [
            "Music commands are message commands, not slash commands. Use the subscription prefix shown on the selected bot or subscription.",
            "Choose a command group for the detailed command list.",
          ],
          options: [
            {
              label: "Playback commands",
              description:
                "Play, pause, resume, stop, skip, loop, autoplay, and volume.",
              value: "topic:users:music-playback",
              emoji: "▶️",
            },
            {
              label: "Queue and utility",
              description: "Queue, nowplaying, shuffle, and ping.",
              value: "topic:users:music-queue",
              emoji: "📜",
            },
            {
              label: "Channel assignment",
              description: "Come, leave, and the channel-affinity rules.",
              value: "topic:users:music-channel",
              emoji: "🔊",
            },
          ],
          placeholder: "Open a music command group",
        });
      case "topic:users:music-playback":
        return buildNode({
          state,
          title: "Music Playback Commands",
          color: Colors.Blurple,
          breadcrumbs: ["Help", "Users", "Music Commands", "Playback"],
          backState: "topic:users:music",
          body: MUSIC_COMMAND_GROUPS.playback,
        });
      case "topic:users:music-queue":
        return buildNode({
          state,
          title: "Music Queue And Utility Commands",
          color: Colors.Blurple,
          breadcrumbs: ["Help", "Users", "Music Commands", "Queue And Utility"],
          backState: "topic:users:music",
          body: MUSIC_COMMAND_GROUPS.queue,
        });
      case "topic:users:music-channel":
        return buildNode({
          state,
          title: "Music Channel Commands",
          color: Colors.Blurple,
          breadcrumbs: [
            "Help",
            "Users",
            "Music Commands",
            "Channel Assignment",
          ],
          backState: "topic:users:music",
          body: MUSIC_COMMAND_GROUPS.channel,
        });
      case "topic:users:routing":
        return buildNode({
          state,
          title: "Voice Routing Behavior",
          color: Colors.Blurple,
          breadcrumbs: ["Help", "Users", "Voice Routing Behavior"],
          backState: "section:users",
          body: [
            "Voice-scoped commands only respond from the bot assigned to your current voice channel. If a bot is already in another channel, it ignores that voice command.",
            "When no bot is already in the target channel, the system elects the lowest-id free bot in the guild. Global commands like `come`, `leave`, and music-bot `ping` use the lowest-id online bot as the responder.",
          ],
        });
      case "topic:administrators:overview":
        return buildNode({
          state,
          title: "Administrator Role Overview",
          color: Colors.Orange,
          breadcrumbs: ["Help", "Administrators", "Role Overview"],
          backState: "section:administrators",
          body: [
            "A subscription administrator is a delegated operator attached to one subscription. The role exists to let someone run the bot fleet for that subscription without giving away global system control.",
            "Admins are resolved per subscription. They are not Discord-role based in the controller itself.",
          ],
        });
      case "topic:administrators:actions":
        return buildNode({
          state,
          title: "Administrator Allowed Actions",
          color: Colors.Orange,
          breadcrumbs: ["Help", "Administrators", "Allowed Actions"],
          backState: "section:administrators",
          body: [
            "Subscription admins can open `/dashboard` and operate the bots they manage. That includes start, stop, restart, profile edit, settings edit, freeze or unfreeze, and scaling within the current subscription capacity.",
            "Admins can also redeem a valid code in extend mode against subscriptions they can see through the redeem flow.",
          ],
        });
      case "topic:administrators:limits":
        return buildNode({
          state,
          title: "Administrator Restrictions",
          color: Colors.Orange,
          breadcrumbs: ["Help", "Administrators", "Restrictions"],
          backState: "section:administrators",
          body: [
            "Subscription admins cannot use `/system`, cannot mutate the token pool, cannot replace token secrets, and cannot run reset or observability owner commands.",
            "Subscription admins also do not control global owner lists and should not be treated as system-level operators.",
          ],
        });
      case "topic:system-owners:overview": {
        const summary = context.baseActor.isSystemOwner
          ? await this._buildOwnerLiveSummary()
          : "You are viewing the system-owner documentation without current owner capability.";
        return buildNode({
          state,
          title: "System Owner Overview",
          color: Colors.Gold,
          breadcrumbs: ["Help", "System Owners", "Overview"],
          backState: "section:system-owners",
          body: [
            "System owners are the top-level actors. They control subscription lifecycle, token security, bot fleet orchestration, observability, resets, and logging configuration.",
            summary,
          ],
        });
      }
      case "topic:system-owners:subscriptions":
        return buildNode({
          state,
          title: "System Owner Subscription Controls",
          color: Colors.Gold,
          breadcrumbs: ["Help", "System Owners", "Subscription Controls"],
          backState: "section:system-owners",
          body: [
            "This group is the authoritative subscription control surface.",
            SYSTEM_COMMAND_GROUPS.subscriptions.join("\n"),
          ],
        });
      case "topic:system-owners:tokens":
        return buildNode({
          state,
          title: "System Owner Token Controls",
          color: Colors.Gold,
          breadcrumbs: ["Help", "System Owners", "Token Controls"],
          backState: "section:system-owners",
          body: [
            "This group controls encrypted token storage, token health, and live bot-token bindings.",
            SYSTEM_COMMAND_GROUPS.tokens.join("\n"),
          ],
        });
      case "topic:system-owners:bots":
        return buildNode({
          state,
          title: "System Owner Bot Controls",
          color: Colors.Gold,
          breadcrumbs: ["Help", "System Owners", "Bot Controls"],
          backState: "section:system-owners",
          body: [
            "This group controls runtime instances and identity migration.",
            SYSTEM_COMMAND_GROUPS.bots.join("\n"),
          ],
        });
      case "topic:system-owners:profiles-licenses":
        return buildNode({
          state,
          title: "System Owner Profiles And Licenses",
          color: Colors.Gold,
          breadcrumbs: ["Help", "System Owners", "Profiles And Licenses"],
          backState: "section:system-owners",
          body: [
            "Profiles and license codes are separate owner surfaces but they directly affect how bots look and how subscriptions are sold or extended.",
            SYSTEM_COMMAND_GROUPS.profiles.join("\n"),
            SYSTEM_COMMAND_GROUPS.licenses.join("\n"),
          ],
        });
      case "topic:system-owners:observability":
        return buildNode({
          state,
          title: "System Owner Observability And Resets",
          color: Colors.Gold,
          breadcrumbs: ["Help", "System Owners", "Observability And Resets"],
          backState: "section:system-owners",
          body: [
            "Audit, notifications, validation, and resets are the operational safety surface. Use them to inspect system state before or after invasive actions.",
            SYSTEM_COMMAND_GROUPS.observability.join("\n"),
          ],
        });
      default:
        return buildNode({
          state,
          title: "Help Topic Not Found",
          color: Colors.Red,
          breadcrumbs: ["Help"],
          backState: "home",
          body: "That help topic does not exist.",
        });
    }
  }
}

export default HelpService;
