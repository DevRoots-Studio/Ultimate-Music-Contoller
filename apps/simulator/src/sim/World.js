import "./env.js";
import { Core } from "@umc/core/Core.js";
import { Fleet } from "@umc/player/Fleet.js";
import { Controller } from "@umc/bot/Controller.js";
import { SimClient, SimDiscord, textOf } from "./SimDiscord.js";
import {
  botIdOf,
  CONTROLLER_ID,
  secretOf,
  SimApi,
  SimOutput,
  SimSources,
  SimVoice,
} from "./fakes.js";

/** Waits until something is true, because bots do some of their work in the background. */
export async function until(check, what = "it", timeout = 3_000) {
  const end = Date.now() + timeout;
  for (;;) {
    const result = await check();
    if (result) return result;
    if (Date.now() > end) throw new Error(`${what} didn't happen in ${timeout} ms`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

/**
 * A server with a subscription and its bots, all on this computer: the real core, the real fleet
 * and the real bots, but a pretended Discord, pretended songs and no sound.
 */
export class World {
  /**
   * @param {object} [options]
   * @param {number} [options.bots] how many music bots the subscription has, 0 for no subscription
   * @param {number} [options.spare] more tokens in the stock
   * @param {string} [options.prefix] for commands in chat
   * @param {number} [options.speed] how fast songs play
   * @param {boolean} [options.controller] whether the controller runs too
   */
  static async create({ bots = 1, spare = 0, prefix = "", speed = 1, controller = false } = {}) {
    const world = new World();
    const discord = new SimDiscord();
    world.discord = discord;
    world.owner = discord.addPerson("Nora", { isManager: true });
    world.sam = discord.addPerson("Sam");
    world.lina = discord.addPerson("Lina");
    world.text = discord.addChannel("music");
    world.voice = discord.addChannel("Lounge", { voice: true });
    world.other = discord.addChannel("Gaming", { voice: true });
    discord.guild.ownerId = world.owner.id;

    world.api = new SimApi(discord);
    world.core = new Core({ discord: world.api, database: ":memory:" });
    await world.core.open();
    world.system = discord.addPerson("System owner");
    world.core.settings.update({ ownerIds: [world.system.id] });

    /** Other servers by ID, for subscriptions that aren't in the first one. */
    world.servers = new Map();
    world.sources = new SimSources();
    world.clients = new Map();
    /** Bots whose login fails, by ID, with the error. */
    world.loginErrors = new Map();
    world.fleet = new Fleet(world.core, {
      sources: world.sources,
      bot: {
        client: (_intents, bot) => {
          const client = new SimClient(discord, {
            id: bot.id,
            failLogin: world.loginErrors.get(bot.id),
            home: world.servers.get(bot.guildId),
          });
          world.clients.set(bot.id, client);
          return client;
        },
        output: () => new SimOutput({ speed }),
        voice: (options) => new SimVoice({ ...options, discord }),
      },
    });
    world.core.fleet = world.fleet;
    for (let number = 1; number <= bots + spare; number += 1) {
      await world.core.tokens.add(secretOf(botIdOf(number)), { by: world.system.id });
    }
    if (bots > 0) {
      const { subscription } = await world.core.subscriptions.create({
        ...{ guildId: discord.guild.id, ownerId: world.owner.id, maxBots: bots, duration: "30d" },
        by: world.system.id,
      });
      world.subscriptionId = subscription.id;
      if (prefix)
        await world.core.subscriptions.setPrefix(world.subscriptionId, prefix, {
          by: world.owner.id,
        });
    }
    if (controller) {
      world.controller = new Controller(world.core, {
        client: () => new SimClient(discord, { id: CONTROLLER_ID, name: "Controller" }),
      });
      await world.controller.start("");
    }
    return world;
  }

  /** The music bots, in the order in which they answer. */
  get bots() {
    return [...this.fleet.bots.values()].sort((a, b) => a.id.localeCompare(b.id));
  }

  get bot() {
    return this.bots[0];
  }

  /** What the bots wrote in the text channel and is still there. */
  get messages() {
    return this.discord
      .visible(this.text.id)
      .filter((message) => message.payload && !message.ephemeralFor);
  }

  get last() {
    return this.messages.at(-1);
  }

  /** The message with the player of the first bot. */
  get player() {
    return this.bot.panel.message?.stored;
  }

  get lastText() {
    return textOf(this.last?.payload);
  }

  join(person, channel = this.voice) {
    this.discord.moveTo(person.id, channel?.id ?? null);
  }

  command(person, name, options, { bot = this.bot, channel = this.text } = {}) {
    return this.discord.command(bot.client, person, channel, name, options);
  }

  click(person, id, input, message = this.player) {
    return this.discord.click(message, person, id, input);
  }

  say(person, content) {
    return this.discord.say(person, this.text, content);
  }

  /** Someone uses a command of the controller. */
  manage(person, name, options = {}, channel = this.text) {
    return this.discord.command(this.controller.client, person, channel, name, options);
  }

  async close() {
    await this.controller?.stop();
    await this.fleet.shutdown();
    this.core.close();
  }
}
