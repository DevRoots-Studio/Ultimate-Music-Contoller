import { createHash } from "node:crypto";
import { ActivityType, Client, Events, GatewayIntentBits, Options } from "discord.js";
import { modal } from "@umc/core/ui/kit.js";
import { withTimeout } from "@umc/core/utils/helpers.js";
import logger from "@umc/core/utils/logger.js";
import Config from "@umc/core/config/config.js";
import * as bots from "./areas/bots.js";
import * as dashboard from "./areas/dashboard.js";
import * as help from "./areas/help.js";
import * as licenses from "./areas/licenses.js";
import * as redeem from "./areas/redeem.js";
import * as subscriptions from "./areas/subscriptions.js";
import * as system from "./areas/system.js";
import * as tokens from "./areas/tokens.js";
import { Request } from "./Request.js";
import { Router } from "./router.js";

const AREAS = [dashboard, redeem, help, system, subscriptions, bots, tokens, licenses];
const PRESENCE_MS = 60_000;
const COMMANDS_KEY = "controller.commands";

const createClient = () =>
  new Client({
    intents: [GatewayIntentBits.Guilds],
    makeCache: Options.cacheWithLimits({
      ...Options.DefaultMakeCacheSettings,
      MessageManager: 0,
      ReactionManager: 0,
      GuildStickerManager: 0,
      GuildEmojiManager: 0,
      PresenceManager: 0,
    }),
    allowedMentions: { parse: [] },
  });

/** The Discord bot with which people manage their music bots. */
export class Controller {
  /**
   * @param {import("@umc/core/Core.js").Core} core
   * @param {{ client?: () => Client }} [options] the simulator brings its own client
   */
  constructor(core, { client = createClient } = {}) {
    this.core = core;
    this.client = client();
    this.icon = core.emojis.for(null);
    this.router = new Router();
    this.commands = new Map();
    this.timer = null;
    this.shown = 0;
    for (const area of AREAS) {
      this.router.add(area.routes);
      for (const command of area.commands ?? []) this.commands.set(command.name, command);
    }
  }

  async start(token) {
    const { client } = this;
    client.on(Events.Error, (error) => logger.error("Discord client", "Controller", error));
    client.on(Events.InteractionCreate, (interaction) => this._onInteraction(interaction));
    const ready = new Promise((resolve) => client.once(Events.ClientReady, resolve));
    await client.login(token);
    await withTimeout(ready, Config.STARTUP.READY_TIMEOUT, "Discord didn't answer in time");
    this.icon = this.core.emojis.for(client.application.id);
    this._showPresence();
    this.timer = setInterval(() => this._showPresence(), PRESENCE_MS);
    this.timer.unref();
    logger.success(`Controller online as ${client.user.username}`, "Controller");
    await this._registerCommands().catch((error) =>
      logger.error("The commands couldn't be registered", "Controller", error),
    );
    void this.core.emojis.sync(client.application.id, token);
  }

  async stop() {
    clearInterval(this.timer);
    await this.client.destroy();
  }

  /** Opens a dialog from a command, as if its button had been pressed. */
  async open(request, name) {
    const { interaction } = request;
    const action = this.router.actions.get(name);
    const { title, fields } = action.form(request, null);
    await interaction.showModal(modal({ id: name, title, fields }));
  }

  async _onInteraction(interaction) {
    if (!interaction.isRepliable()) return;
    const request = new Request(this, interaction);
    const name = interaction.commandName ?? interaction.customId?.split(":")[0];
    try {
      if (interaction.isChatInputCommand()) {
        const command = this.commands.get(interaction.commandName);
        const options = Object.fromEntries(
          interaction.options.data.map((option) => [option.name, option.value]),
        );
        if (command) await command.run(request, options);
        this._relay(request, `/${name}`);
      } else if (await this.router.handle(request)) {
        this._relay(request, name);
      } else {
        await request.tell("info", "This button is from an older version", "Use `/dashboard`.");
      }
    } catch (error) {
      if (error.name !== "DomainError") logger.error(`"${name}" failed`, "Controller", error);
      await request
        .fail(error)
        .catch((reason) => logger.debug(`No answer: ${reason.message}`, "Controller"));
    }
  }

  _relay(request, action) {
    this.core.audit.relay({
      category: "interactions",
      action,
      userId: request.userId,
      guildId: request.guildId,
    });
  }

  /** The commands as Discord wants them. */
  commandList() {
    return [...this.commands.values()].map(({ name, description, options = [], isHidden }) => ({
      name,
      description,
      options,
      // In servers and in direct messages, where hidden commands show for everyone but refuse.
      contexts: [0, 1],
      integration_types: [0],
      ...(isHidden ? { default_member_permissions: "0" } : {}),
    }));
  }

  /** Discord limits this, so it only happens after a change. */
  async _registerCommands() {
    const commands = this.commandList();
    const { store } = this.core.settings;
    const hash = createHash("sha256")
      .update(this.client.application.id + JSON.stringify(commands))
      .digest("hex")
      .slice(0, 16);
    if (store.getString(COMMANDS_KEY) === hash) return;
    await this.client.application.commands.set(commands);
    store.setString(COMMANDS_KEY, hash);
    logger.info(`${commands.length} commands registered`, "Controller");
  }

  _showPresence() {
    const { online, playing } = this.core.fleet.statistics();
    const lines = [
      `${online} music bots online`,
      playing > 0 ? `${playing} playing right now` : "/help shows how it works",
      "/dashboard for your bots",
    ];
    this.client.user.setPresence({
      status: "online",
      activities: [
        { name: "status", state: lines[this.shown % lines.length], type: ActivityType.Custom },
      ],
    });
    this.shown += 1;
  }
}
