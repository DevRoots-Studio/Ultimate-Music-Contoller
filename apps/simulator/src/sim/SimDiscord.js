import { EventEmitter } from "node:events";
import { Collection, ComponentType, MessageFlags, PermissionsBitField } from "discord.js";
import { checkMessage, checkModal } from "./payloadRules.js";

/** Discord closes an interaction that isn't answered in three seconds. */
const ANSWER_MS = 3_000;
const EDITS = 5;
const EDIT_WINDOW_MS = 5_000;
const ALL = new PermissionsBitField(PermissionsBitField.All);

let counter = 0;
/** Snowflakes in the order they were made. */
export const nextId = () => String(700_000_000_000_000_000n + BigInt(++counter));

const without = (payload) => {
  const { withResponse: _withResponse, failIfNotExists: _failIfNotExists, ...rest } = payload;
  return structuredClone(rest);
};

/**
 * One server with people, channels and voice, and as many bots as connect to it. Everything a bot
 * sends is checked against Discord's rules; what breaks one is kept in `problems`.
 */
export class SimDiscord extends EventEmitter {
  constructor({ guildId = nextId(), name = "Test server" } = {}) {
    super();
    this.guild = { id: guildId, name, ownerId: null };
    this.people = new Map();
    this.roles = new Collection();
    this.channels = new Map();
    this.clients = new Map();
    this.voice = new Map();
    this.problems = [];
    this.directMessages = [];
    this.voiceStatus = new Map();
    this.edits = [];
  }

  problem(text) {
    this.problems.push(text);
    this.emit("change");
  }

  addPerson(name, { id = nextId(), isManager = false, bot = false } = {}) {
    const person = {
      id,
      name,
      bot,
      isManager,
      username: name.toLowerCase(),
      roles: new Set(),
    };
    this.people.set(id, person);
    return person;
  }

  addRole(name) {
    const role = { id: nextId(), name };
    this.roles.set(role.id, role);
    return role;
  }

  /** `direct` makes it the private conversation between someone and a bot. */
  addChannel(name, { voice = false, limit = 0, direct = false } = {}) {
    const denied = new Set();
    const channel = { id: nextId(), name, voice, limit, direct, messages: [], denied };
    this.channels.set(channel.id, channel);
    return channel;
  }

  /** Moves someone between voice channels, or out with null. */
  moveTo(userId, channelId) {
    const before = this.voice.get(userId) ?? null;
    if (before === channelId) return;
    if (channelId) this.voice.set(userId, channelId);
    else this.voice.delete(userId);
    for (const client of this.clients.values()) {
      if (!client.isReady()) continue;
      const state = (id) => ({ id: userId, guild: client.view.guild, channelId: id });
      client.emit("voiceStateUpdate", state(before), state(channelId ?? null));
    }
    this.emit("change");
  }

  inVoice(channelId) {
    return [...this.voice].filter(([, id]) => id === channelId).map(([userId]) => userId);
  }

  /** What a person sees of a message, for tests. */
  visible(channelId) {
    return this.channels.get(channelId).messages.filter((message) => !message.isDeleted);
  }

  /** Someone writes in a channel. */
  async say(person, channel, content) {
    const id = nextId();
    channel.messages.push({ id, authorId: person.id, content, payload: null, isDeleted: false });
    this.emit("change");
    const work = [...this.clients.values()]
      .filter((client) => client.isReady())
      .flatMap((client) => {
        const message = client.messageFrom(id, person, channel, content);
        return client.listeners("messageCreate").map((listener) => listener(message));
      });
    await Promise.all(work);
  }

  /** Someone uses a slash command. @returns {SimInteraction} */
  command(client, person, channel, commandName, options = {}, extra = {}) {
    const interaction = new SimInteraction(client, person, channel, {
      commandName,
      options,
      ...extra,
    });
    return interaction.dispatch();
  }

  /**
   * Someone presses a button or chooses from a menu of a message.
   * @param {{ values?: string[] }} [input]
   */
  click(message, person, customId, { values } = {}) {
    const component = findComponent(message.payload, customId);
    const client = this.clients.get(message.authorId);
    if (!component) throw new Error(`"${customId}" isn't in the message`);
    if (component.disabled) throw new Error(`"${customId}" is disabled`);
    if (component.options && values) {
      const known = new Set(component.options.map((option) => option.value));
      const wrong = values.find((value) => !known.has(value));
      if (wrong) throw new Error(`"${wrong}" isn't a choice of "${customId}"`);
    }
    const channel = this.channels.get(message.channelId);
    return new SimInteraction(client, person, channel, {
      message,
      customId,
      values,
      component,
    }).dispatch();
  }

  /** Someone sends a dialog that an interaction opened. */
  submit(opened, values) {
    const { modal, client, person, channel, message } = opened;
    if (!modal) throw new Error("No dialog is open");
    return new SimInteraction(client, person, channel, {
      customId: modal.custom_id,
      message: message?.stored,
      fields: readFields(modal, values, this.people),
    }).dispatch();
  }

  /** Sends any ID, as someone could with a changed client. No message or dialog has to exist. */
  forge(client, person, channel, customId, { values, isDialog = false } = {}) {
    const fields = isDialog ? new Collection() : undefined;
    const details = { customId, values, fields };
    return new SimInteraction(client, person, channel, details).dispatch();
  }

  check(problems, where) {
    for (const problem of problems) this.problem(`${where}: ${problem}`);
  }

  countEdit(message) {
    const now = Date.now();
    this.edits = this.edits.filter((edit) => now - edit.at < EDIT_WINDOW_MS);
    this.edits.push({ at: now, id: message.id });
    const recent = this.edits.filter((edit) => edit.id === message.id).length;
    if (recent > EDITS) this.problem(`${recent} edits of one message in five seconds`);
  }
}

/** Buttons, menus and menu items of a payload, by custom_id. */
export function* walk(node) {
  if (Array.isArray(node)) {
    for (const entry of node) yield* walk(entry);
  } else if (node && typeof node === "object") {
    if (node.type) yield node;
    for (const value of Object.values(node)) yield* walk(value);
  }
}

export const findComponent = (payload, customId) =>
  [...walk(payload?.components)].find((node) => node.custom_id === customId);

/** All text of a payload. */
export function textOf(payload) {
  const parts = [];
  const visit = (node) => {
    if (Array.isArray(node)) node.forEach(visit);
    else if (node && typeof node === "object") {
      for (const [key, value] of Object.entries(node)) {
        if (["content", "label", "description", "title", "placeholder"].includes(key)) {
          if (typeof value === "string") parts.push(value);
        } else visit(value);
      }
    }
  };
  visit(payload?.components);
  return parts.join("\n").replaceAll("\\", "");
}

function readFields(modal, values, people) {
  const fields = new Collection();
  const known = new Set();
  for (const { component } of modal.components) {
    if (!component) continue;
    const { custom_id: id, type } = component;
    known.add(id);
    const given = values[id];
    if (type === ComponentType.TextInput) {
      const value = given ?? component.value ?? "";
      if (component.required !== false && !value) throw new Error(`"${id}" is required`);
      if (component.max_length && value.length > component.max_length) {
        throw new Error(`"${id}" is too long`);
      }
      fields.set(id, { type, customId: id, value: String(value) });
    } else if (type === ComponentType.Checkbox) {
      fields.set(id, { type, customId: id, value: given ?? component.default ?? false });
    } else if (type === ComponentType.RadioGroup) {
      const chosen = given ?? component.options.find((option) => option.default)?.value ?? null;
      if (chosen !== null && !component.options.some((option) => option.value === chosen)) {
        throw new Error(`"${chosen}" isn't a choice of "${id}"`);
      }
      if (component.required !== false && chosen === null) throw new Error(`"${id}" is required`);
      fields.set(id, { type, customId: id, value: chosen });
    } else if (type === ComponentType.FileUpload) {
      const files = new Collection((given ?? []).map((file) => [file.id, file]));
      fields.set(id, { type, customId: id, attachments: files });
    } else {
      const preset = [
        ...(component.default_values ?? []).map((entry) => entry.id),
        ...(component.options ?? [])
          .filter((option) => option.default)
          .map((option) => option.value),
      ];
      const chosen = given === undefined ? preset : [given].flat().filter(Boolean);
      if (component.required !== false && chosen.length === 0)
        throw new Error(`"${id}" is required`);
      const users = new Collection(
        chosen.filter((entry) => people.has(entry)).map((entry) => [entry, people.get(entry)]),
      );
      fields.set(id, { type, customId: id, values: chosen, users });
    }
  }
  const unknown = Object.keys(values).find((id) => !known.has(id));
  if (unknown) throw new Error(`The dialog has no field "${unknown}"`);
  return fields;
}

/** The part of a discord.js client that the bots use. */
export class SimClient extends EventEmitter {
  constructor(
    discord,
    { id, name = `Bot ${id.slice(-2)}`, failLogin = null, isInServer = true, home = discord.guild },
  ) {
    super();
    this.discord = discord;
    /** The server it is in. Only the first one has channels and people. */
    this.home = home;
    this.failLogin = failLogin;
    this.ready = false;
    this.ws = { ping: 42 };
    this.presence = null;
    this.registered = null;
    this.person = discord.people.get(id) ?? discord.addPerson(name, { id, bot: true });
    this.user = {
      id,
      username: this.person.name,
      displayName: this.person.name,
      tag: this.person.name,
      avatar: null,
      displayAvatarURL: () => "https://cdn.discordapp.com/embed/avatars/0.png",
      setPresence: (presence) => {
        this.presence = presence;
      },
      setUsername: async (value) => {
        this.person.name = value;
        this.user.username = value;
        discord.emit("change");
      },
      avatarURL: () => this.person.avatar ?? null,
      bannerURL: () => this.person.banner ?? null,
      setAvatar: async (picture) => {
        this.person.avatar = picture && `https://cdn.discordapp.com/avatars/${id}/new.png`;
      },
      setBanner: async (picture) => {
        this.person.banner = picture && `https://cdn.discordapp.com/banners/${id}/new.png`;
      },
    };
    this.application = {
      id,
      commands: {
        set: async (commands) => {
          this.registered = structuredClone(commands);
          for (const command of commands) {
            if (!/^[\p{L}\p{N}_-]{1,32}$/u.test(command.name) || command.description.length > 100) {
              discord.problem(`command ${command.name}: name or description not allowed`);
            }
          }
          return new Collection();
        },
      },
    };
    this.rest = {
      put: async (route, { body }) => {
        const channelId = /^\/channels\/(\d+)\/voice-status$/.exec(route)?.[1];
        if (channelId) discord.voiceStatus.set(channelId, body.status);
      },
    };
    this.view = this._view();
    const { guild } = this.view;
    this.guilds = { cache: new Collection(isInServer ? [[guild.id, guild]] : []) };
    const { channels } = this.view;
    this.channels = {
      cache: channels,
      fetch: async (channelId) => {
        const channel = channels.get(channelId);
        if (!channel) throw Object.assign(new Error("Unknown Channel"), { code: 10003 });
        return channel;
      },
    };
    this.users = { cache: new Collection() };
  }

  isReady() {
    return this.ready;
  }

  async login() {
    if (this.failLogin) throw this.failLogin;
    this.discord.clients.set(this.user.id, this);
    setImmediate(() => {
      this.ready = true;
      this.emit("clientReady", this);
      this.discord.emit("change");
    });
  }

  async destroy() {
    this.ready = false;
    if (this.discord.clients.get(this.user.id) === this) this.discord.clients.delete(this.user.id);
    this.discord.moveTo(this.user.id, null);
    this.removeAllListeners();
  }

  member(userId) {
    const { discord, view } = this;
    const person = discord.people.get(userId);
    if (!person) return null;
    return {
      id: userId,
      displayName: person.name,
      user: { id: userId, bot: person.bot, username: person.username },
      roles: { cache: { has: (roleId) => person.roles.has(roleId) } },
      permissions: {
        has: (flag) => person.isManager && ALL.has(flag),
      },
      voice: {
        suppress: false,
        get channelId() {
          return discord.voice.get(userId) ?? null;
        },
        get channel() {
          return view.channels.get(discord.voice.get(userId)) ?? null;
        },
      },
      toString: () => `<@${userId}>`,
    };
  }

  messageFrom(id, person, channel, content) {
    const view = this.view.channels.get(channel.id);
    return {
      id,
      content,
      author: { id: person.id, bot: person.bot, username: person.username },
      member: this.member(person.id),
      guild: this.view.guild,
      guildId: this.view.guild.id,
      channel: view,
      channelId: channel.id,
      reply: (payload) => view.send(payload),
    };
  }

  /** Posts a checked message. @returns the message as discord.js would give it */
  post(channel, payload, { ephemeralFor = null } = {}) {
    const clean = without(payload);
    this.discord.check(checkMessage(clean), `Message in #${channel.name}`);
    const stored = {
      id: nextId(),
      channelId: channel.id,
      authorId: this.user.id,
      payload: clean,
      ephemeralFor,
      isDeleted: false,
    };
    channel.messages.push(stored);
    this.discord.emit("change");
    return this.wrap(stored);
  }

  wrap(stored) {
    const { discord } = this;
    return {
      id: stored.id,
      stored,
      edit: async (payload) => {
        if (stored.isDeleted) throw Object.assign(new Error("Unknown Message"), { code: 10008 });
        const clean = without(payload);
        discord.check(checkMessage(clean), "Edited message");
        if (!stored.ephemeralFor) discord.countEdit(stored);
        stored.payload = clean;
        discord.emit("change");
        return this.wrap(stored);
      },
      delete: async () => {
        stored.isDeleted = true;
        discord.emit("change");
      },
    };
  }

  _view() {
    const { discord } = this;
    const client = this;
    const guild = {
      id: client.home.id,
      get name() {
        return client.home.name;
      },
      roles: { cache: discord.roles },
      members: {
        get me() {
          return client.member(client.user.id);
        },
      },
      leave: async () => {
        this.guilds.cache.delete(guild.id);
      },
    };
    /** Always up to date, because channels can be added while the bot runs. */
    const views = new Map();
    const known = this.home === discord.guild ? discord.channels : new Map();
    const channels = {
      get: (id) => {
        const channel = known.get(id);
        if (!channel) return undefined;
        if (!views.has(id)) views.set(id, this._channel(channel, guild));
        return views.get(id);
      },
      has: (id) => known.has(id),
      *values() {
        for (const id of known.keys()) yield channels.get(id);
      },
    };
    guild.channels = { cache: channels };
    return { guild, channels };
  }

  _channel(channel, guild) {
    const { discord } = this;
    const client = this;
    return {
      id: channel.id,
      name: channel.name,
      guild,
      type: channel.voice ? 2 : 0,
      rawPosition: 0,
      isVoiceBased: () => channel.voice,
      isTextBased: () => true,
      get members() {
        return new Collection(discord.inVoice(channel.id).map((id) => [id, client.member(id)]));
      },
      get full() {
        return channel.limit > 0 && discord.inVoice(channel.id).length >= channel.limit;
      },
      get lastMessageId() {
        return channel.messages.findLast((message) => !message.isDeleted)?.id ?? null;
      },
      permissionsFor: (who) =>
        channel.denied.has(who.id)
          ? new PermissionsBitField(0n)
          : new PermissionsBitField(
              ALL.bitfield &
                ~PermissionsBitField.Flags.MoveMembers &
                ~PermissionsBitField.Flags.Administrator,
            ),
      send: async (payload) => client.post(channel, payload),
      sendTyping: async () => {},
    };
  }
}

/** One use of a command, a button, a menu or a dialog, with Discord's rules for answering. */
export class SimInteraction {
  constructor(client, person, channel, details) {
    this.client = client;
    this.person = person;
    this.channel = channel;
    this.createdAt = Date.now();
    this.replied = false;
    this.deferred = false;
    this.answers = [];
    this.modal = null;
    this.details = details;
    this.commandName = details.commandName;
    this.customId = details.customId;
    this.values = details.values ?? [];
    this.message = details.message ? client.wrap(details.message) : null;
    this.fields = details.fields ? { fields: details.fields } : null;
    this.user = { id: person.id, username: person.username, bot: false };
    this.member = channel.direct ? null : client.member(person.id);
    this.guild = channel.direct ? null : client.view.guild;
    this.guildId = this.guild?.id ?? null;
    this.channelId = channel.id;
    this.waiting = null;
    this.choices = null;
  }

  /** Hands it to the bot and waits until every listener is done. */
  async dispatch() {
    const { discord } = this.client;
    const label = this.commandName ? `/${this.commandName}` : this.customId;
    for (const listener of this.client.listeners("interactionCreate")) {
      await listener(this.facade());
    }
    await this.settled?.();
    if (!this.replied && !this.deferred && !this.modal && !this.choices) {
      discord.problem(`${label} got no answer`);
    }
    if (this.deferred === "reply" && !this.replied) discord.problem(`${label} thinks forever`);
    return this;
  }

  get last() {
    return this.answers.at(-1) ?? null;
  }

  get text() {
    return this.answers.map((answer) => textOf(answer.payload)).join("\n");
  }

  _acknowledge(kind) {
    const label = this.commandName ?? this.customId;
    if (this.replied || this.deferred || this.modal) {
      throw new Error(`${label} was already answered (${kind})`);
    }
    if (Date.now() - this.createdAt > ANSWER_MS) {
      this.client.discord.problem(`${label} was answered after more than three seconds`);
    }
  }

  _send(payload) {
    const isPrivate = Boolean(payload.flags & MessageFlags.Ephemeral);
    const message = this.client.post(this.channel, payload, {
      ephemeralFor: isPrivate || this.isPrivate ? this.person.id : null,
    });
    this.answers.push(message.stored);
    return message;
  }

  /** What the bot gets. It has the names of discord.js. */
  facade() {
    const sim = this;
    const { details } = this;
    const data = Object.entries(details.options ?? {}).map(([name, value]) => ({ name, value }));
    const optionValue = (name) => details.options?.[name] ?? null;
    const own = {
      get replied() {
        return sim.replied;
      },
      get deferred() {
        return Boolean(sim.deferred);
      },
      isChatInputCommand: () => Boolean(sim.commandName) && !details.focused,
      isAutocomplete: () => Boolean(details.focused),
      isButton: () => details.component?.type === ComponentType.Button,
      isAnySelectMenu: () => Boolean(details.values),
      isModalSubmit: () => Boolean(sim.fields),
      isMessageComponent: () => Boolean(details.component),
      isRepliable: () => !details.focused,
      isFromMessage: () => Boolean(sim.message),
      inGuild: () => Boolean(sim.guild),
      /** What was chosen in a menu of people or channels. */
      get users() {
        const { people } = sim.client.discord;
        return new Collection(
          sim.values
            .filter((id) => people.has(id))
            .map((id) => [id, { id, username: people.get(id).username, bot: people.get(id).bot }]),
        );
      },
      get channels() {
        const { channels } = sim.client.view;
        return new Collection(
          sim.values.filter((id) => channels.has(id)).map((id) => [id, channels.get(id)]),
        );
      },
      options: {
        data,
        getFocused: () => details.focused ?? "",
        getString: optionValue,
        getInteger: optionValue,
        getBoolean: optionValue,
        getSubcommand: () => details.subcommand ?? null,
      },
      async reply(payload) {
        sim._acknowledge("reply");
        sim.replied = true;
        return { resource: { message: sim._send(payload) } };
      },
      async deferReply({ flags = 0 } = {}) {
        sim._acknowledge("deferReply");
        sim.isPrivate = Boolean(flags & MessageFlags.Ephemeral);
        sim.deferred = "reply";
      },
      async editReply(payload) {
        if (sim.deferred === "reply" && !sim.replied) {
          sim.replied = true;
          sim.original = sim._send(payload);
          return sim.original;
        }
        if (sim.original) return sim.original.edit(payload);
        if (sim.deferred === "update" || sim.updated) return sim.message.edit(payload);
        if (sim.replied) return sim.client.wrap(sim.answers[0]).edit(payload);
        throw new Error("Nothing to edit yet");
      },
      async followUp(payload) {
        if (!sim.replied && !sim.deferred) throw new Error("followUp before an answer");
        return sim._send(payload);
      },
      async deferUpdate() {
        sim._acknowledge("deferUpdate");
        sim.deferred = "update";
      },
      async update(payload) {
        sim._acknowledge("update");
        sim.replied = true;
        sim.updated = true;
        sim.answers.push(sim.message.stored);
        return sim.message.edit(payload);
      },
      async showModal(modal) {
        sim._acknowledge("showModal");
        if (sim.fields) throw new Error("A dialog can't open another dialog");
        sim.client.discord.check(checkModal(modal), `Dialog ${modal.custom_id}`);
        sim.modal = structuredClone(modal);
        sim.client.discord.emit("change");
      },
      async respond(choices) {
        sim.choices = choices;
      },
    };
    const names = [
      ...["client", "commandName", "customId", "values", "message", "fields", "user", "member"],
      ...["guild", "guildId", "channelId"],
    ];
    for (const name of names) own[name] = sim[name];
    own.channel = this.client.view.channels.get(this.channel.id);
    own.componentType = details.component?.type;
    return own;
  }
}
