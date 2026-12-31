import AuditRepository from "../database/repositories/AuditRepository.js";
import RedactionService from "../security/RedactionService.js";
import { invalid } from "../utils/errors.js";
import { isValidDiscordId, truncate } from "../utils/helpers.js";
import logger from "../utils/logger.js";
import { card, message, plain, text, timestamp } from "../ui/kit.js";

/** Each category can go to its own Discord channel. */
export const LOG_CATEGORIES = Object.freeze({
  high: "Important changes",
  low: "Routine changes",
  tokens: "Token stock",
  redeems: "Redeemed licences",
  code_generates: "Created licences",
  uses: "Music bot usage",
  start_working: "Bots starting and stopping",
  profiles: "Bot profiles",
  interactions: "Use of the controller",
  infractions: "Refused music commands",
});

/** A person, a program with a key ("service:name") or the system itself. */
const byLine = (id) =>
  id ? (isValidDiscordId(id) ? `<@${id}>` : `\`${plain(id, 80)}\``) : "the system";

export class AuditService {
  constructor(core) {
    this.core = core;
    this.repository = new AuditRepository();
  }

  /**
   * Records what happened. It never throws: a full disk must not stop someone's music.
   * @param {{ category: keyof typeof LOG_CATEGORIES, action: string, by?: string | null, botId?: string | null, guildId?: string | null, details?: object, status?: "success" | "failed" }} entry
   */
  log({ category, action, by = null, botId = null, guildId = null, details = {}, status }) {
    const entry = {
      category,
      action,
      userId: by,
      botId,
      guildId,
      details: RedactionService.redactValue(details),
      status: status ?? "success",
    };
    try {
      this.repository.createLog(entry);
    } catch (error) {
      logger.error(`"${action}" couldn't be written to the audit log`, "Audit", error);
    }
    this.core.events.emit("audit", { ...entry, createdAt: new Date().toISOString() });
    this._post(entry).catch((error) =>
      logger.warn(`Audit message not sent: ${error.message}`, "Audit"),
    );
  }

  /** Shows something in its log channel without storing it. For what happens all the time. */
  relay(entry) {
    this._post({ details: {}, ...entry }).catch((error) =>
      logger.warn(`Log message not sent: ${error.message}`, "Audit"),
    );
  }

  list(query) {
    return this.repository.list(query).map(({ detailsJson, ...row }) => {
      let details;
      try {
        details = JSON.parse(detailsJson ?? "{}");
      } catch {
        // Old rows can hold plain text.
        details = { note: detailsJson };
      }
      return { ...row, details };
    });
  }

  channels() {
    const saved = new Map(this.repository.listLogSettings().map((row) => [row.category, row]));
    return Object.entries(LOG_CATEGORIES).map(([category, label]) => {
      const row = saved.get(category);
      const channelId = isValidDiscordId(row?.channelId) ? row.channelId : null;
      return { category, label, channelId, enabled: Boolean(channelId && row.isEnabled) };
    });
  }

  /** @param {string | null} channelId null turns the category off */
  setChannel(category, channelId, { by = null } = {}) {
    if (!Object.hasOwn(LOG_CATEGORIES, category)) throw invalid("Unknown log category.");
    if (channelId && !isValidDiscordId(channelId)) throw invalid("That isn't a channel ID.");
    this.repository.updateLogChannel(category, channelId ?? "none", Boolean(channelId));
    this.log({
      category: "high",
      action: "Log channel changed",
      by,
      details: { category, channelId },
    });
  }

  async _post(entry) {
    const setting = this.repository.findLogSetting(entry.category);
    if (!setting?.isEnabled || !isValidDiscordId(setting.channelId)) return;
    const details = Object.keys(entry.details ?? {}).length
      ? truncate(JSON.stringify(entry.details, null, 2).replaceAll("```", "'''"), 1_500)
      : null;
    await this.core.discord.sendToChannel(
      setting.channelId,
      message(
        card(
          entry.status === "failed" ? "danger" : "brand",
          text(
            `### ${entry.status === "failed" ? "⛔ Failed: " : ""}${plain(entry.action)}`,
            `-# ${LOG_CATEGORIES[entry.category]} · ${timestamp(new Date(), "F")}`,
          ),
          text(
            `**By:** ${byLine(entry.userId)}`,
            entry.botId && `**Bot:** <@${entry.botId}>`,
            entry.guildId && `**Server:** \`${entry.guildId}\``,
          ),
          details && text(`\`\`\`json\n${details}\n\`\`\``),
        ),
      ),
    );
  }
}
