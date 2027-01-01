import { REST, Routes } from "discord.js";
import { unavailable } from "../utils/errors.js";
import logger from "../utils/logger.js";

const USER_CACHE_MS = 10 * 60_000;
const TIMEOUT_MS = 15_000;
/** Discord answers with these codes when a person can't be messaged. */
const CLOSED_DMS = new Set([50007, 50278]);

const FLAG = { presence: 0b11 << 12, members: 0b11 << 14, messageContent: 0b11 << 18 };

const avatarOf = (user) =>
  user.avatar
    ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=256`
    : `https://cdn.discordapp.com/embed/avatars/${Number(BigInt(user.id) >> 22n) % 6}.png`;

const toIdentity = (user) => ({
  id: user.id,
  name: user.global_name || user.username,
  avatarUrl: avatarOf(user),
  isBot: Boolean(user.bot),
});

/**
 * Everything the core asks Discord over HTTP. It works without a gateway connection, so the API can
 * send notifications while no bot runs in the same process. The simulator replaces this class.
 */
export class DiscordApi {
  /** @param {string | null} token the controller's token */
  constructor(token = null) {
    this.token = token;
    this.rest = token ? this._client(token) : null;
    this.users = new Map();
  }

  /** Who a token belongs to, or null when Discord refuses it. Throws when Discord can't be asked. */
  async identify(token) {
    const rest = this._client(token);
    try {
      const [user, application] = await Promise.all([
        rest.get(Routes.user()),
        rest.get(Routes.currentApplication()),
      ]);
      const has = (flag) => (application.flags & flag) !== 0;
      return {
        ...toIdentity(user),
        applicationId: application.id,
        intents: {
          messageContent: has(FLAG.messageContent),
          members: has(FLAG.members),
          presence: has(FLAG.presence),
        },
      };
    } catch (error) {
      if (error.status === 401) return null;
      throw unavailable("Discord can't be reached to check the token. Try again soon.", error);
    }
  }

  /** @returns {Promise<{ id: string, name: string, avatarUrl: string } | null>} */
  async user(id) {
    const cached = this.users.get(id);
    if (cached && cached.until > Date.now()) return cached.identity;
    if (!this.rest) return null;
    try {
      const identity = toIdentity(await this.rest.get(Routes.user(id)));
      this._remember(id, identity);
      return identity;
    } catch (error) {
      if (error.status === 404) this._remember(id, null);
      return null;
    }
  }

  /** @returns {Promise<{ sent: boolean, reason?: string }>} never throws */
  async sendToUser(userId, payload) {
    if (!this.rest) return { sent: false, reason: "The controller has no connection" };
    try {
      const channel = await this.rest.post(Routes.userChannels(), {
        body: { recipient_id: userId },
      });
      return await this._post(channel.id, payload);
    } catch (error) {
      const reason = CLOSED_DMS.has(error.code)
        ? "The user doesn't accept direct messages"
        : error.message;
      logger.debug(`Direct message to ${userId} failed: ${reason}`, "Discord");
      return { sent: false, reason };
    }
  }

  async sendToChannel(channelId, payload) {
    if (!this.rest) return { sent: false, reason: "The controller has no connection" };
    try {
      return await this._post(channelId, payload);
    } catch (error) {
      logger.warn(`Message to channel ${channelId} failed: ${error.message}`, "Discord");
      return { sent: false, reason: error.message };
    }
  }

  async listApplicationEmojis(applicationId, token) {
    const { items } = await this._client(token).get(Routes.applicationEmojis(applicationId));
    return items;
  }

  createApplicationEmoji(applicationId, token, { name, image }) {
    return this._client(token).post(Routes.applicationEmojis(applicationId), {
      body: { name, image: `data:image/png;base64,${image.toString("base64")}` },
    });
  }

  deleteApplicationEmoji(applicationId, token, emojiId) {
    return this._client(token).delete(Routes.applicationEmoji(applicationId, emojiId));
  }

  async _post(channelId, { allowedMentions, ...payload }) {
    await this.rest.post(Routes.channelMessages(channelId), {
      body: { ...payload, allowed_mentions: allowedMentions ?? { parse: [] } },
    });
    return { sent: true };
  }

  _remember(id, identity) {
    if (this.users.size > 2_000) this.users.clear();
    this.users.set(id, { identity, until: Date.now() + USER_CACHE_MS });
  }

  _client(token) {
    if (token === this.token && this.rest) return this.rest;
    return new REST({ version: "10", timeout: TIMEOUT_MS, retries: 2 }).setToken(token);
  }
}
