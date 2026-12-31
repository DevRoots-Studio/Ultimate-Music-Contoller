import { answers, card, message, notice, text } from "@umc/core/ui/kit.js";
import { DomainError, invalid, publicMessage } from "@umc/core/utils/errors.js";
import { MessageFlags } from "discord.js";

const MARK = { success: "✅", warning: "⚠️", danger: "⛔", info: "ℹ️" };

/**
 * One command, click or sent dialog. The controller works in one private message: a command opens
 * it, and everything after that changes it.
 */
export class Request {
  /**
   * @param {import("./Controller.js").Controller} controller
   * @param {import("discord.js").Interaction} interaction
   */
  constructor(controller, interaction) {
    this.controller = controller;
    this.core = controller.core;
    this.icon = controller.icon;
    this.interaction = interaction;
    this.userId = interaction.user.id;
    this.guildId = interaction.guildId ?? null;
    this.values = interaction.values ?? [];
  }

  /** For the audit log. */
  get by() {
    return { by: this.userId };
  }

  get isSystemOwner() {
    return this.core.access.isSystemOwner(this.userId);
  }

  get isSubmit() {
    return this.interaction.isModalSubmit();
  }

  get answers() {
    return answers(this.interaction);
  }

  /** Refuses a bot in a dialog's menu of people. It could never answer or press anything. */
  requirePerson(field) {
    const chosen = this.interaction.fields.fields.get(field)?.users?.first();
    if (chosen?.bot) throw invalid("Choose a person. A bot can't own a subscription.");
  }

  /** Whether there is a message of ours that can change. */
  get _hasMessage() {
    return this.isSubmit ? this.interaction.isFromMessage() : !this.interaction.commandName;
  }

  /** Tells Discord that the answer takes longer than three seconds. */
  async wait() {
    if (this.interaction.deferred || this.interaction.replied) return;
    if (this._hasMessage) await this.interaction.deferUpdate();
    else await this.interaction.deferReply({ flags: MessageFlags.Ephemeral });
  }

  /**
   * Shows a view in the message.
   * @param {object} view
   * @param {["success" | "warning" | "danger" | "info", ...string[]]} [note] what just happened
   */
  async show(view, note) {
    const payload = note ? { ...view, components: [noteCard(note), ...view.components] } : view;
    const { interaction } = this;
    if (interaction.deferred || interaction.replied) await interaction.editReply(payload);
    else if (this._hasMessage) await interaction.update(payload);
    else await interaction.reply({ ...payload, flags: payload.flags | MessageFlags.Ephemeral });
  }

  /** Something of its own that leaves the open view as it is. */
  async tell(tone, title, ...details) {
    const { interaction } = this;
    const payload = notice(tone, title, ...details);
    const isWaiting = interaction.deferred && !interaction.replied && !this._hasMessage;
    if (isWaiting) return interaction.editReply(payload);
    const answer = { ...payload, flags: payload.flags | MessageFlags.Ephemeral };
    if (interaction.deferred || interaction.replied) return interaction.followUp(answer);
    return interaction.reply(answer);
  }

  fail(error) {
    return this.tell(error instanceof DomainError ? "warning" : "danger", publicMessage(error));
  }
}

const noteCard = ([tone, title, ...details]) =>
  card(tone, text(`${MARK[tone]} **${title}**`, ...details));

/** Adds the bots that didn't start to a note, because the change itself did work. */
export function withFailures(note, failed = []) {
  if (failed.length === 0) return note;
  const [, title, ...details] = note;
  const shown = failed.slice(0, 5).map(({ botId, message: reason }) => `<@${botId}>: ${reason}`);
  return [
    "warning",
    title,
    ...details,
    `${failed.length} bot(s) didn't start. The system tries again by itself.`,
    ...shown.map((line) => `-# ${line}`),
  ];
}

/** For a list or a menu without anything in it. */
export const emptyView = (title, hint, ...components) =>
  message(card("muted", text(`### ${title}`, hint), ...components));
