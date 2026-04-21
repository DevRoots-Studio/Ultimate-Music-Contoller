import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  PermissionFlagsBits,
} from "discord.js";
import Config from "../../config/config.js";
import SystemSettingsRepository from "../database/repositories/SystemSettingsRepository.js";
import logger from "../utils/logger.js";

const EMOJI_REGISTRY_KEY_PREFIX = "emoji.registry.";
const MANAGED_EMOJI_REASON = "UMC managed emoji sync";
const MAX_EMOJI_SIZE_BYTES = 256 * 1024;

function isHttpUrl(value) {
  try {
    const parsed = new URL(String(value));
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function normalizeEmojiKey(value) {
  return String(value || "")
    .trim()
    .replaceAll("\\", "/");
}

function sanitizeEmojiName(key, explicitName = null) {
  const candidate = explicitName || `umc_${key}`;
  const normalized = candidate
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");

  if (normalized.length >= 2 && normalized.length <= 32) {
    return normalized;
  }

  const digest = crypto
    .createHash("sha1")
    .update(key)
    .digest("hex")
    .slice(0, 8);
  const trimmed = normalized.slice(0, 23).replace(/_+$/g, "");
  return `${trimmed || "umc"}_${digest}`.slice(0, 32);
}

function createMarkdown({ emojiId, emojiName, animated }) {
  const prefix = animated ? "a" : "";
  return `<${prefix}:${emojiName}:${emojiId}>`;
}

function chunkDefinitions(definitions) {
  return Array.isArray(definitions) ? definitions : [];
}

class EmojiService {
  constructor(mainController) {
    this.mainController = mainController;
    this.systemSettingsRepository = new SystemSettingsRepository();
    this.definitions = new Map();
    this.registryCache = new Map();
  }

  async initialize() {
    logger.info("Initializing Emoji Service...", "EmojiService");
    await this.reloadDefinitions();
    logger.success("Emoji Service initialized", "EmojiService");
  }

  async reloadDefinitions() {
    const definitionEntries = await this._loadManifestEntries();
    const nextDefinitions = new Map();

    for (const entry of chunkDefinitions(definitionEntries)) {
      try {
        const normalized = await this._normalizeDefinition(entry);
        if (!normalized) {
          continue;
        }

        nextDefinitions.set(normalized.key, normalized);
      } catch (error) {
        logger.warn(
          `Skipping emoji definition '${entry?.key || "unknown"}': ${error.message}`,
          "EmojiService",
        );
      }
    }

    this.definitions = nextDefinitions;
    logger.info(
      `Loaded ${this.definitions.size} emoji definition(s) from ${Config.EMOJIS.DIRECTORY}`,
      "EmojiService",
    );
  }

  async syncAllRunningBots() {
    const botManager =
      this.mainController?.subControllerManager?.localSubController?.botManager;
    const bots = botManager?.getAllBots?.() || [];

    for (const musicBot of bots) {
      await this.syncMusicBot(musicBot);
    }
  }

  async syncMusicBot(musicBot) {
    const botId = this._resolveBotId(musicBot);
    if (!botId || this.definitions.size === 0) {
      return null;
    }

    const guildId = this._resolveGuildId(musicBot);
    if (!guildId) {
      logger.warn(
        `Skipping emoji sync for bot ${botId}: no assigned guild`,
        "EmojiService",
      );
      return null;
    }

    const guild = await this._fetchGuild(musicBot, guildId);
    if (!guild) {
      logger.warn(
        `Skipping emoji sync for bot ${botId}: guild ${guildId} not reachable`,
        "EmojiService",
      );
      return null;
    }

    const emojiCollection = await guild.emojis.fetch().catch((error) => {
      logger.warn(
        `Failed to fetch emojis for guild ${guildId}: ${error.message}`,
        "EmojiService",
      );
      return null;
    });
    if (!emojiCollection) {
      return null;
    }

    const me = guild.members?.me || (await guild.members.fetchMe().catch(() => null));
    const canManageExpressions = Boolean(
      me?.permissions?.any?.([
        PermissionFlagsBits.CreateGuildExpressions,
        PermissionFlagsBits.ManageGuildExpressions,
      ]),
    );

    const currentRegistry = this._getRegistry(botId);
    const nextRegistry = {};
    let created = 0;
    let reused = 0;
    let refreshed = 0;

    for (const definition of this.definitions.values()) {
      let emoji =
        emojiCollection.find(
          (candidate) => candidate.name === definition.emojiName,
        ) || null;
      const currentEntry = currentRegistry[definition.key] || null;
      const sourceChanged =
        Boolean(definition.sourceHash) &&
        Boolean(currentEntry?.sourceHash) &&
        currentEntry.sourceHash !== definition.sourceHash;

      if (emoji && sourceChanged && canManageExpressions) {
        await emoji.delete(MANAGED_EMOJI_REASON).catch((error) => {
          logger.warn(
            `Failed to refresh emoji ${definition.emojiName} for bot ${botId}: ${error.message}`,
            "EmojiService",
          );
        });
        emojiCollection.delete(emoji.id);
        emoji = null;
        refreshed += 1;
      }

      if (!emoji && definition.asset && canManageExpressions) {
        emoji = await guild.emojis
          .create({
            attachment: definition.asset.buffer,
            name: definition.emojiName,
          })
          .catch((error) => {
            logger.warn(
              `Failed to create emoji ${definition.emojiName} for bot ${botId}: ${error.message}`,
              "EmojiService",
            );
            return null;
          });

        if (emoji) {
          emojiCollection.set(emoji.id, emoji);
          created += 1;
        }
      } else if (emoji) {
        reused += 1;
      }

      if (!emoji) {
        continue;
      }

      nextRegistry[definition.key] = {
        emojiId: emoji.id,
        emojiName: emoji.name,
        markdown: createMarkdown({
          emojiId: emoji.id,
          emojiName: emoji.name,
          animated: emoji.animated,
        }),
        animated: emoji.animated === true,
        guildId: guild.id,
        sourceRef: definition.sourceRef,
        sourceHash: definition.sourceHash,
        updatedAt: new Date().toISOString(),
      };
    }

    this._saveRegistry(botId, nextRegistry);

    logger.info(
      `Emoji sync complete for bot ${botId}: created=${created} reused=${reused} refreshed=${refreshed} registered=${Object.keys(nextRegistry).length}`,
      "EmojiService",
    );

    return {
      botId,
      guildId,
      created,
      reused,
      refreshed,
      registered: Object.keys(nextRegistry).length,
    };
  }

  get(botId, key, fallback, options = {}) {
    const resolvedBotId = this._normalizeId(botId);
    const resolvedKey = normalizeEmojiKey(key);
    if (!resolvedBotId || !resolvedKey) {
      return fallback;
    }

    const registry = this._getRegistry(resolvedBotId);
    const entry = registry[resolvedKey];
    if (!entry?.emojiId || !entry?.emojiName) {
      return fallback;
    }

    if (options.asComponent) {
      return {
        id: entry.emojiId,
        name: entry.emojiName,
        animated: entry.animated === true,
      };
    }

    return entry.markdown || fallback;
  }

  getForSubscription(subscription, key, fallback, options = {}) {
    const botId = this._extractPrimaryBotId(subscription);
    if (!botId) {
      return fallback;
    }

    return this.get(botId, key, fallback, options);
  }

  getRegistry(botId) {
    return this._getRegistry(botId);
  }

  async _loadManifestEntries() {
    const manifestDirectory = path.resolve(Config.EMOJIS.DIRECTORY);
    if (!fs.existsSync(manifestDirectory)) {
      fs.mkdirSync(manifestDirectory, { recursive: true });
      return [];
    }

    const manifestFiles = fs
      .readdirSync(manifestDirectory)
      .filter((fileName) => fileName.endsWith(".json"))
      .sort();
    const definitions = [];

    for (const fileName of manifestFiles) {
      const filePath = path.join(manifestDirectory, fileName);
      try {
        const raw = fs.readFileSync(filePath, "utf8");
        const parsed = JSON.parse(raw);

        for (const [key, value] of Object.entries(parsed)) {
          definitions.push({
            key,
            value,
            filePath,
          });
        }
      } catch (error) {
        logger.warn(
          `Failed to load emoji manifest ${fileName}: ${error.message}`,
          "EmojiService",
        );
      }
    }

    return definitions;
  }

  async _normalizeDefinition(entry) {
    const key = normalizeEmojiKey(entry?.key);
    if (!key) {
      return null;
    }

    let sourceValue = null;
    let explicitName = null;

    if (typeof entry.value === "string") {
      sourceValue = entry.value;
    } else if (entry.value && typeof entry.value === "object") {
      sourceValue = entry.value.source || entry.value.url || entry.value.file;
      explicitName = entry.value.name || null;
    }

    if (!sourceValue) {
      throw new Error("missing source");
    }

    const sourceRef = this._resolveSourceRef(entry.filePath, sourceValue);
    const asset = await this._loadAsset(sourceRef);
    const emojiName = sanitizeEmojiName(key, explicitName);

    return {
      key,
      emojiName,
      sourceRef,
      sourceHash: asset?.sourceHash || null,
      asset,
    };
  }

  _resolveSourceRef(filePath, sourceValue) {
    if (isHttpUrl(sourceValue)) {
      return sourceValue;
    }

    if (path.isAbsolute(sourceValue)) {
      return sourceValue;
    }

    return path.resolve(path.dirname(filePath), sourceValue);
  }

  async _loadAsset(sourceRef) {
    if (isHttpUrl(sourceRef)) {
      const response = await fetch(sourceRef);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const arrayBuffer = await response.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      return this._buildAssetDescriptor(sourceRef, buffer);
    }

    if (!fs.existsSync(sourceRef)) {
      throw new Error(`local file not found: ${sourceRef}`);
    }

    const buffer = fs.readFileSync(sourceRef);
    return this._buildAssetDescriptor(sourceRef, buffer);
  }

  _buildAssetDescriptor(sourceRef, buffer) {
    if (buffer.length > MAX_EMOJI_SIZE_BYTES) {
      throw new Error(
        `emoji asset exceeds Discord upload limit (${buffer.length} bytes)`,
      );
    }

    const sourceHash = crypto.createHash("sha256").update(buffer).digest("hex");
    const extension = path.extname(
      isHttpUrl(sourceRef) ? new URL(sourceRef).pathname : sourceRef,
    );

    return {
      buffer,
      sourceHash,
      animated: extension.toLowerCase() === ".gif",
    };
  }

  _fetchGuild(musicBot, guildId) {
    return (
      musicBot?.client?.guilds?.cache?.get?.(guildId) ||
      musicBot?.client?.guilds?.fetch?.(guildId).catch(() => null) ||
      null
    );
  }

  _getRegistry(botId) {
    const normalizedBotId = this._normalizeId(botId);
    if (!normalizedBotId) {
      return {};
    }

    if (!this.registryCache.has(normalizedBotId)) {
      const persisted = this.systemSettingsRepository.getJson(
        `${EMOJI_REGISTRY_KEY_PREFIX}${normalizedBotId}`,
        {},
      );
      this.registryCache.set(normalizedBotId, persisted || {});
    }

    return this.registryCache.get(normalizedBotId) || {};
  }

  _saveRegistry(botId, registry) {
    const normalizedBotId = this._normalizeId(botId);
    if (!normalizedBotId) {
      return;
    }

    this.registryCache.set(normalizedBotId, registry);
    this.systemSettingsRepository.setJson(
      `${EMOJI_REGISTRY_KEY_PREFIX}${normalizedBotId}`,
      registry,
    );
  }

  _resolveBotId(musicBot) {
    return this._normalizeId(musicBot?.config?.botId);
  }

  _resolveGuildId(musicBot) {
    const raw =
      musicBot?.config?.serverId ??
      musicBot?.config?.subscription?.serverId ??
      musicBot?.config?.subscription?.server_id ??
      null;

    if (typeof raw === "string") {
      const value = raw.trim();
      return value === "" ? null : value;
    }

    if (raw && typeof raw === "object") {
      const nested = raw.serverId || raw.server_id || raw.id || null;
      return this._normalizeId(nested);
    }

    return null;
  }

  _extractPrimaryBotId(subscription) {
    const bots = Array.isArray(subscription?.bots) ? subscription.bots : [];
    for (const bot of bots) {
      const botId = bot?.bot_id || bot?.botId || bot?.id || null;
      if (botId) {
        return this._normalizeId(botId);
      }
    }

    return this._normalizeId(subscription?.bot_id || subscription?.botId || null);
  }

  _normalizeId(value) {
    if (typeof value !== "string") {
      return null;
    }

    const normalized = value.trim();
    return normalized === "" ? null : normalized;
  }
}

export default EmojiService;
