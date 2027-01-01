import { MessageFlags, PermissionFlagsBits } from "discord.js";
import { publicMessage } from "@umc/core/utils/errors.js";
import { notice } from "@umc/core/ui/kit.js";
import { translator } from "./i18n.js";

/** Thrown to answer a person. The key is a text in i18n.js. */
export class Refusal extends Error {
  constructor(key, values = {}) {
    super(key);
    this.key = key;
    this.values = values;
  }
}

/** One request of one person: a chat message, a slash command or a click. */
export class Context {
  /**
   * @param {import("./MusicBot.js").MusicBot} bot
   * @param {{ message?: import("discord.js").Message, interaction?: import("discord.js").Interaction }} source
   */
  constructor(bot, { message = null, interaction = null }) {
    this.bot = bot;
    this.message = message;
    this.interaction = interaction;
    const source = message ?? interaction;
    this.guild = source.guild;
    this.channel = source.channel;
    this.member = source.member;
    this.user = message ? message.author : interaction.user;
    this.settings = bot.core.player.getSettings(bot.id, this.guild.id);
    this.locale = this.settings.locale ?? bot.core.settings.defaultLocale;
    this.t = translator(this.locale);
    this.icon = bot.icon;
    this.isUpdate = false;
  }

  get player() {
    return this.bot.player;
  }

  get voiceChannel() {
    return this.member?.voice?.channel ?? null;
  }

  /** Tells Discord that the answer takes longer than three seconds. */
  async defer({ ephemeral = false } = {}) {
    if (this.message) {
      await this.channel.sendTyping?.().catch(() => {});
    } else if (!this.interaction.deferred && !this.interaction.replied) {
      await this.interaction.deferReply({ flags: ephemeral ? MessageFlags.Ephemeral : undefined });
    }
  }

  /** Accepts a click whose result shows in the player. Later answers are new messages. */
  async acknowledge() {
    await this.interaction.deferUpdate();
    this.isUpdate = true;
  }

  /** @returns {Promise<import("discord.js").Message | null>} */
  async reply(payload, { ephemeral = false } = {}) {
    if (this.message) {
      return this.message
        .reply({ ...payload, failIfNotExists: false })
        .catch(() => this.channel.send(payload));
    }
    const { interaction } = this;
    // A click that was acknowledged with deferUpdate keeps its message; the answer is a new one.
    const isWaiting = interaction.deferred && !interaction.replied && !this.isUpdate;
    if (isWaiting) return interaction.editReply(payload);
    const answer = ephemeral
      ? { ...payload, flags: payload.flags | MessageFlags.Ephemeral }
      : payload;
    if (interaction.replied || interaction.deferred) return interaction.followUp(answer);
    const response = await interaction.reply({ ...answer, withResponse: true });
    return response?.resource?.message ?? null;
  }

  say(key, values, { tone = "success", ephemeral = false } = {}) {
    return this.reply(notice(tone, this.t(key, values)), { ephemeral });
  }

  async fail(error) {
    const text =
      error instanceof Refusal
        ? this.t(error.key, error.values)
        : publicMessage(error, this.t("error.unknown"));
    await this.reply(notice(error instanceof Refusal ? "warning" : "danger", text), {
      ephemeral: true,
    });
  }

  /** The person has to be with the bot. @param {{ playing?: boolean }} [options] */
  requireVoice({ playing = false } = {}) {
    const channel = this.voiceChannel;
    const mine = this.bot.channelId;
    if (!channel) throw new Refusal("error.join_first");
    if (mine && mine !== channel.id && this.bot.isBusy) {
      this.bot.reportInfraction(this);
      throw new Refusal("error.other_channel", { channel: `<#${mine}>` });
    }
    if (playing && !this.player.isActive) throw new Refusal("error.nothing_playing");
    return channel;
  }

  get canManage() {
    return (
      this.member?.permissions?.has?.(PermissionFlagsBits.ManageGuild) ||
      this.bot.core.access.levelOf(this.user.id, this.bot.subscription) !== "none"
    );
  }

  /** Whether this person may control the music, not only add to it. */
  get canControl() {
    const { djRoleId } = this.settings;
    if (!djRoleId || !this.guild.roles.cache.has(djRoleId)) return true;
    return (
      this.member?.roles?.cache?.has(djRoleId) || this.canManage || this.bot.listeners.length <= 1
    );
  }

  requireControl() {
    if (!this.canControl) {
      throw new Refusal("error.dj_only", { role: `<@&${this.settings.djRoleId}>` });
    }
  }
}
