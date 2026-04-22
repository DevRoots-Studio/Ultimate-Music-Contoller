import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import Config from "../../config/config.js";
import SystemSettingsRepository from "../database/repositories/SystemSettingsRepository.js";
import logger from "../utils/logger.js";

const EMOJI_REGISTRY_KEY_PREFIX = "emoji.registry.";
const MANAGED_EMOJI_REASON = "UMC managed emoji sync";
const MAX_EMOJI_SIZE_BYTES = 256 * 1024;
const RATE_LIMIT_RETRY_INITIAL_MS = 1000;
const RATE_LIMIT_RETRY_MAX_MS = 60000;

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

    const client = musicBot?.client;
    if (!client?.application) {
      logger.warn(
        `Skipping emoji sync for bot ${botId}: no application client available`,
        "EmojiService",
      );
      return null;
    }

    const emojiCollection = await client.application.emojis.fetch().catch((error) => {
      logger.warn(
        `Failed to fetch emojis for bot ${botId}: ${error.message}`,
        "EmojiService",
      );
      return null;
    });
    if (!emojiCollection) {
      return null;
    }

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

      if (emoji && sourceChanged) {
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

      if (!emoji && definition.asset) {
        emoji = await this._createEmojiWithRateLimit(
          client,
          definition,
          botId,
          emojiCollection,
        );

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

  _isRateLimitError(error) {
    if (!error) return false;

    const message = String(error?.message || "").toLowerCase();
    const statusCode = error?.status || error?.code;

    // Check for 429 status code (Too Many Requests)
    if (statusCode === 429) return true;

    // Check for rate limit indicators in error message
    if (message.includes("rate limit") || message.includes("429")) return true;

    // Check for Discord.js specific rate limit error
    if (error?.retry_after !== undefined) return true;

    return false;
  }

  _getRetryAfterMs(error) {
    if (!error) return null;

    // Discord.js stores retry_after in milliseconds
    if (typeof error.retry_after === "number") {
      return Math.min(error.retry_after, RATE_LIMIT_RETRY_MAX_MS);
    }

    // Check for Retry-After header value (in seconds)
    const retryAfter = error.headers?.get?.("retry-after");
    if (retryAfter) {
      const ms = parseInt(retryAfter, 10) * 1000;
      return Number.isFinite(ms) ? Math.min(ms, RATE_LIMIT_RETRY_MAX_MS) : null;
    }

    return null;
  }

  async _sleepWithLogging(ms, botId, reason = "") {
    const seconds = Math.ceil(ms / 1000);
    const reasonText = reason ? ` (${reason})` : "";
    logger.warn(
      `Rate limit detected for bot ${botId}${reasonText}. Pausing emoji sync for ${seconds} seconds...`,
      "EmojiService",
    );

    return new Promise((resolve) => {
      setTimeout(() => {
        logger.info(
          `Rate limit pause complete for bot ${botId}. Resuming emoji sync...`,
          "EmojiService",
        );
        resolve();
      }, ms);
    });
  }

  async _createEmojiWithRateLimit(
    client,
    definition,
    botId,
    emojiCollection,
    attempt = 1,
  ) {
    const maxAttempts = 3;

    try {
      return await client.application.emojis.create({
        attachment: definition.asset.buffer,
        name: definition.emojiName,
      });
    } catch (error) {
      if (this._isRateLimitError(error)) {
        const retryAfterMs =
          this._getRetryAfterMs(error) || RATE_LIMIT_RETRY_INITIAL_MS;
        const reason = `Attempt ${attempt}/${maxAttempts}`;

        await this._sleepWithLogging(retryAfterMs, botId, reason);

        if (attempt < maxAttempts) {
          return this._createEmojiWithRateLimit(
            client,
            definition,
            botId,
            emojiCollection,
            attempt + 1,
          );
        } else {
          logger.error(
            `Failed to create emoji ${definition.emojiName} for bot ${botId} after ${maxAttempts} attempts due to persistent rate limiting`,
            "EmojiService",
          );
          return null;
        }
      } else {
        // Non-rate-limit error
        logger.warn(
          `Failed to create emoji ${definition.emojiName} for bot ${botId}: ${error.message}`,
          "EmojiService",
        );
        return null;
      }
    }
  }
}

export default EmojiService;
