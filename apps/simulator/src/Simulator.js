import { randomUUID } from "node:crypto";
import { ApplicationCommandOptionType as Option } from "discord.js";

const MAX_DIALOGS = 50;

/** What the page of the simulator shows, and what people do on it. */
export class Simulator {
  constructor(world) {
    this.world = world;
    this.listeners = new Set();
    /** Open dialogs by a key, until someone sends them. */
    this.dialogs = new Map();
    this.isScheduled = false;
    world.discord.on("change", () => this.announce());
  }

  /** Several changes at once make one message. */
  announce() {
    if (this.isScheduled) return;
    this.isScheduled = true;
    setTimeout(() => {
      this.isScheduled = false;
      for (const response of this.listeners) response.write("data: change\n\n");
    }, 30);
  }

  listen(response) {
    response.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" });
    response.write(": hello\n\n");
    this.listeners.add(response);
    response.on("close", () => this.listeners.delete(response));
  }

  /** Everything that one person sees. */
  state(viewerId) {
    const { discord, controller } = this.world;
    const people = [...discord.people.values()];
    const viewer = discord.people.get(viewerId) ?? this.world.owner;
    const clients = [controller?.client, ...this.world.bots.map((bot) => bot.client)].filter(
      (client) => client?.isReady() && client.home === discord.guild,
    );
    return {
      viewer: viewer.id,
      server: discord.guild.name,
      people: people.map(({ id, name, bot, isManager }) => ({
        ...{ id, name, bot, isManager },
        channelId: discord.voice.get(id) ?? null,
        isOnline: !bot || discord.clients.has(id),
        activity: discord.clients.get(id)?.presence?.activities?.[0]?.name ?? null,
      })),
      channels: [...discord.channels.values()].map((channel) => ({
        id: channel.id,
        name: channel.name,
        voice: channel.voice,
        status: discord.voiceStatus.get(channel.id) || null,
        messages: discord
          .visible(channel.id)
          .filter(({ ephemeralFor }) => !ephemeralFor || ephemeralFor === viewer.id)
          .slice(-30)
          .map(({ id, authorId, content, payload, ephemeralFor }) => ({
            ...{ id, content, payload },
            authorId: authorId ?? controller?.client.user.id,
            isPrivate: Boolean(ephemeralFor),
          })),
      })),
      directMessages: discord.directMessages
        .filter(({ userId }) => userId === viewer.id)
        .slice(-10)
        .map(({ id, payload }) => ({ id, payload, authorId: controller?.client.user.id })),
      bots: clients.map((client) => ({
        id: client.user.id,
        name: client.person.name,
        commands: (client.registered ?? []).map(({ name, description, options = [] }) => ({
          ...{ name, description },
          options: options.map((option) => ({
            ...{ name: option.name, description: option.description, type: Option[option.type] },
            ...{ required: option.required ?? false, choices: option.choices ?? null },
          })),
        })),
      })),
      problems: discord.problems.slice(-10),
    };
  }

  async act({ as, type, ...rest }) {
    const { discord } = this.world;
    const person = discord.people.get(as);
    if (!person || person.bot) throw new Error("Choose who you are.");
    const channel = discord.channels.get(rest.channelId);
    if (!channel && ["say", "command"].includes(type)) throw new Error("Choose a channel.");
    switch (type) {
      case "move":
        discord.moveTo(person.id, rest.channelId ?? null);
        return {};
      case "say":
        await discord.say(person, channel, String(rest.content).slice(0, 2_000));
        return {};
      case "command": {
        const client = discord.clients.get(rest.botId);
        const known = client?.registered?.some(({ name }) => name === rest.name);
        if (!known) throw new Error("This bot has no such command.");
        return this.answer(
          await discord.command(client, person, channel, rest.name, rest.options ?? {}),
        );
      }
      case "click":
        return this.answer(
          await discord.click(this.message(rest.messageId), person, rest.customId, {
            values: rest.values,
          }),
        );
      case "submit": {
        const opened = this.dialogs.get(rest.dialogId);
        if (!opened || opened.person.id !== person.id) throw new Error("This dialog is gone.");
        const result = await discord.submit(opened, rest.values ?? {});
        this.dialogs.delete(rest.dialogId);
        return this.answer(result);
      }
      default:
        throw new Error("Unknown action");
    }
  }

  message(id) {
    for (const channel of this.world.discord.channels.values()) {
      const found = channel.messages.find((message) => message.id === id && !message.isDeleted);
      if (found) return found;
    }
    throw new Error("This message is gone.");
  }

  /** A dialog goes to the page. Messages arrive with the next state. */
  answer(interaction) {
    if (!interaction.modal) return {};
    const id = randomUUID();
    this.dialogs.set(id, interaction);
    if (this.dialogs.size > MAX_DIALOGS) this.dialogs.delete(this.dialogs.keys().next().value);
    return { dialog: { id, ...interaction.modal } };
  }
}
