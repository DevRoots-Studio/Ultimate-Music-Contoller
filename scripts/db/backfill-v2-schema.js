import fs from "fs";
import path from "path";
import Database from "better-sqlite3";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "../..");

const dbPath = path.resolve(
  process.env.SQLITE_DB_PATH || path.join(repoRoot, "database/sqlite/main.db"),
);

function main() {
  ensureExists(dbPath, "SQLite database not found");

  const db = new Database(dbPath, {
    fileMustExist: true,
  });

  try {
    db.pragma("foreign_keys = ON");
    assertV2TablesExist(db);
    const summary = db.transaction(() => backfillAll(db))();

    console.log("v2-backfill-ok");
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    db.close();
  }
}

function backfillAll(db) {
  const bridgeSubscriptions = db
    .prepare("SELECT * FROM subscriptions ORDER BY created_at ASC, id ASC")
    .all();
  const bridgeBots = db
    .prepare(
      "SELECT * FROM bots ORDER BY subscription_id ASC, created_at ASC, bot_id ASC",
    )
    .all();
  const bridgeProfiles = buildMapByKey(
    db.prepare("SELECT * FROM bot_profiles").all(),
    "bot_id",
  );
  const bridgeTokens = db.prepare("SELECT * FROM tokens ORDER BY id ASC").all();
  const bridgeLicenseCodes = db
    .prepare("SELECT * FROM license_codes ORDER BY created_at ASC, code ASC")
    .all();
  const bridgeLicenseUsage = db
    .prepare("SELECT * FROM license_usage ORDER BY redeemed_at ASC, id ASC")
    .all();
  const bridgeAuditLogs = db
    .prepare("SELECT * FROM audit_logs ORDER BY timestamp ASC, id ASC")
    .all();
  const bridgeNotifications = db
    .prepare("SELECT * FROM notifications ORDER BY created_at ASC, id ASC")
    .all();
  const bridgeSystemSettings = db
    .prepare("SELECT key, value_text, updated_at FROM system_settings")
    .all();
  const bridgeConfig = db.prepare("SELECT key, value, updated_at FROM config").all();
  const bridgeAdmins = db
    .prepare(
      "SELECT * FROM subscription_admins ORDER BY subscription_id ASC, user_id ASC",
    )
    .all();

  const tokensById = new Map(bridgeTokens.map((token) => [token.id, token]));
  const tokensByAssignedBotId = buildMapByKey(bridgeTokens, "used_by_bot_id");
  const tokensByClientId = buildMapByKey(bridgeTokens, "client_id");
  const subscriptionsById = new Map(
    bridgeSubscriptions.map((subscription) => [subscription.id, subscription]),
  );
  const subscriptionIds = new Set(bridgeSubscriptions.map((row) => row.id));
  const ownerIds = loadOwnerIds(db);
  const licenseCodeIds = new Set(bridgeLicenseCodes.map((row) => row.code));

  clearV2Tables(db);
  backfillSystemSettings(db, bridgeSystemSettings, bridgeConfig);
  backfillSubscriptions(db, bridgeSubscriptions);
  backfillSubscriptionAdmins(db, bridgeAdmins);

  const botSlotMap = new Map();
  const assignedTokenIds = new Set();
  const normalizedBots = normalizeBots({
    bridgeBots,
    subscriptionsById,
    bridgeProfiles,
    tokensById,
    tokensByAssignedBotId,
    tokensByClientId,
    assignedTokenIds,
    botSlotMap,
  });

  backfillTokens(db, bridgeTokens, assignedTokenIds);
  backfillBots(db, normalizedBots);
  backfillProfiles(db, normalizedBots);
  backfillLicenseCodes(db, bridgeLicenseCodes);
  backfillLicenseUsage(db, bridgeLicenseUsage, bridgeLicenseCodes, subscriptionIds);
  backfillAuditLogs(
    db,
    bridgeAuditLogs,
    botSlotMap,
    ownerIds,
    subscriptionIds,
    licenseCodeIds,
  );
  backfillNotifications(db, bridgeNotifications, botSlotMap, subscriptionIds);

  return {
    subscriptions: bridgeSubscriptions.length,
    bots: normalizedBots.length,
    tokens: bridgeTokens.length,
    licenseCodes: bridgeLicenseCodes.length,
    licenseUsage: bridgeLicenseUsage.length,
    auditLogs: bridgeAuditLogs.length,
    notifications: bridgeNotifications.length,
  };
}

function clearV2Tables(db) {
  for (const tableName of [
    "notifications_v2",
    "audit_logs_v2",
    "license_usage_v2",
    "bot_profiles_v2",
    "bots_v2",
    "tokens_v2",
    "subscription_admins_v2",
    "license_codes_v2",
    "subscriptions_v2",
    "system_settings_v2",
  ]) {
    db.prepare(`DELETE FROM ${tableName}`).run();
  }
}

function backfillSystemSettings(db, systemSettingsRows, configRows) {
  const insert = db.prepare(
    `INSERT INTO system_settings_v2 (key, value_text, updated_at)
     VALUES (?, ?, ?)`,
  );
  const seen = new Set();

  for (const row of systemSettingsRows) {
    insert.run(row.key, row.value_text, row.updated_at);
    seen.add(row.key);
  }

  for (const row of configRows) {
    if (seen.has(row.key)) continue;
    insert.run(row.key, row.value, row.updated_at || new Date().toISOString());
  }
}

function backfillSubscriptions(db, subscriptions) {
  const insert = db.prepare(
    `INSERT INTO subscriptions_v2 (
       id,
       owner_user_id,
       home_guild_id,
       status,
       max_bots,
       prefix,
       starts_at,
       ends_at,
       freeze_used,
       freeze_started_at,
       cancelled_at,
       created_at,
       updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  for (const row of subscriptions) {
    insert.run(
      row.id,
      row.owner_id,
      row.server_id,
      normalizeSubscriptionStatus(row.status),
      Number(row.max_bots || 1),
      row.prefix || "",
      row.start_date,
      row.end_date,
      normalizeBooleanInt(row.freeze_used),
      row.freeze_started_at || null,
      row.cancelled_at || null,
      row.created_at || row.start_date,
      row.updated_at || row.created_at || row.start_date,
    );
  }
}

function backfillSubscriptionAdmins(db, admins) {
  const insert = db.prepare(
    `INSERT INTO subscription_admins_v2 (
       subscription_id,
       user_id,
       added_by_user_id,
       added_at
     ) VALUES (?, ?, ?, ?)`,
  );

  for (const row of admins) {
    insert.run(
      row.subscription_id,
      row.user_id,
      row.added_by,
      row.added_at,
    );
  }
}

function normalizeBots({
  bridgeBots,
  subscriptionsById,
  bridgeProfiles,
  tokensById,
  tokensByAssignedBotId,
  tokensByClientId,
  assignedTokenIds,
  botSlotMap,
}) {
  const groupedBots = groupBy(bridgeBots, "subscription_id");
  const normalizedBots = [];

  for (const [subscriptionId, bots] of groupedBots.entries()) {
    const subscription = subscriptionsById.get(subscriptionId);
    if (!subscription) {
      throw new Error(`Bot group references missing subscription ${subscriptionId}`);
    }

    bots.forEach((bot, index) => {
      const token = resolveBotToken(
        bot,
        tokensById,
        tokensByAssignedBotId,
        tokensByClientId,
      );
      if (!token) {
        throw new Error(`Bot ${bot.bot_id} has no recoverable token assignment`);
      }

      if (assignedTokenIds.has(token.id)) {
        throw new Error(`Token ${token.id} is assigned to multiple bots`);
      }
      assignedTokenIds.add(token.id);

      const slotIndex = index + 1;
      const stableBotId = buildStableBotId(subscriptionId, slotIndex);
      botSlotMap.set(bot.bot_id, stableBotId);

      normalizedBots.push({
        id: stableBotId,
        subscriptionId,
        tokenId: token.id,
        discordClientId: bot.bot_id,
        slotIndex,
        desiredState: deriveDesiredState(subscription, token),
        createdAt:
          bot.created_at ||
          bridgeProfiles.get(bot.bot_id)?.created_at ||
          subscription.created_at,
        updatedAt:
          bot.updated_at ||
          bridgeProfiles.get(bot.bot_id)?.updated_at ||
          subscription.updated_at ||
          subscription.created_at,
        profile: bridgeProfiles.get(bot.bot_id) || null,
      });
    });
  }

  return normalizedBots;
}

function backfillTokens(db, bridgeTokens, assignedTokenIds) {
  const insert = db.prepare(
    `INSERT INTO tokens_v2 (
       id,
       client_id,
       secret_ciphertext,
       secret_iv,
       secret_auth_tag,
       key_version,
       secret_fingerprint,
       state,
       added_by_user_id,
       added_at,
       last_validated_at,
       last_validation_error,
       notes,
       rotated_from_token_id,
       disabled_at,
       revoked_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  for (const row of bridgeTokens) {
    const envelope = splitEncryptedEnvelope(row.encrypted_token);
    if (!envelope) {
      throw new Error(`Token ${row.client_id} has no encrypted secret envelope`);
    }

    insert.run(
      row.id,
      row.client_id,
      envelope.ciphertext,
      envelope.iv,
      envelope.authTag,
      normalizeKeyVersion(row.token_key_version),
      row.token_fingerprint,
      normalizeTokenState(row, assignedTokenIds),
      row.added_by || "SYSTEM",
      row.added_at || new Date().toISOString(),
      row.last_validated_at || null,
      null,
      row.notes || null,
      null,
      row.status === "disabled" ? row.last_validated_at || row.encrypted_at || null : null,
      row.status === "revoked" ? row.last_validated_at || row.encrypted_at || null : null,
    );
  }
}

function backfillBots(db, normalizedBots) {
  const insert = db.prepare(
    `INSERT INTO bots_v2 (
       id,
       subscription_id,
       token_id,
       discord_client_id,
       slot_index,
       desired_state,
       created_at,
       updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  for (const bot of normalizedBots) {
    insert.run(
      bot.id,
      bot.subscriptionId,
      bot.tokenId,
      bot.discordClientId,
      bot.slotIndex,
      bot.desiredState,
      bot.createdAt,
      bot.updatedAt,
    );
  }
}

function backfillProfiles(db, normalizedBots) {
  const insert = db.prepare(
    `INSERT INTO bot_profiles_v2 (
       bot_id,
       display_name,
       avatar_url,
       banner_url,
       status_text,
       activity_type,
       activity_text,
       permanent_voice_channel_id,
       control_panel_image_url,
       created_at,
       updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  for (const bot of normalizedBots) {
    const profile = bot.profile || {};
    insert.run(
      bot.id,
      profile.name || "Music Bot",
      profile.avatar_url || null,
      profile.banner_url || null,
      profile.status_text || null,
      profile.activity ? "CUSTOM" : null,
      profile.activity || null,
      profile.perm_channel_id || null,
      profile.control_panel_image_url || null,
      profile.created_at || bot.createdAt,
      profile.updated_at || bot.updatedAt,
    );
  }
}

function backfillLicenseCodes(db, licenseCodes) {
  const insert = db.prepare(
    `INSERT INTO license_codes_v2 (
       code,
       duration_spec,
       max_uses,
       max_bots_per_use,
       used_count,
       status,
       note,
       created_by_user_id,
       created_at,
       updated_at,
       expires_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  for (const row of licenseCodes) {
    insert.run(
      row.code,
      row.duration,
      row.max_uses,
      row.max_bots_per_use,
      row.used_count || 0,
      normalizeLicenseStatus(row),
      row.note || null,
      row.created_by || "SYSTEM",
      row.created_at || new Date().toISOString(),
      row.created_at || new Date().toISOString(),
      null,
    );
  }
}

function backfillLicenseUsage(db, usageRows, licenseCodes, subscriptionIds) {
  const insert = db.prepare(
    `INSERT INTO license_usage_v2 (
       id,
       code,
       redeemed_by_user_id,
       beneficiary_user_id,
       subscription_id,
       operation,
       duration_spec,
       previous_ends_at,
       new_ends_at,
       previous_max_bots,
       new_max_bots,
       created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const licenseByCode = new Map(licenseCodes.map((row) => [row.code, row]));

  for (const row of usageRows) {
    const license = licenseByCode.get(row.code);
    insert.run(
      row.id,
      row.code,
      row.actor_user_id || row.user_id,
      row.beneficiary_user_id || row.user_id,
      subscriptionIds.has(row.subscription_id) ? row.subscription_id : null,
      normalizeLicenseOperation(row.operation),
      license?.duration || "unknown",
      null,
      null,
      null,
      null,
      row.redeemed_at || new Date().toISOString(),
    );
  }
}

function backfillAuditLogs(
  db,
  auditLogs,
  botSlotMap,
  ownerIds,
  subscriptionIds,
  licenseCodeIds,
) {
  const insert = db.prepare(
    `INSERT INTO audit_logs_v2 (
       id,
       actor_user_id,
       actor_role,
       action,
       target_type,
       target_id,
       subscription_id,
       bot_id,
       token_id,
       license_code,
       status,
       summary,
       details_json,
       request_id,
       created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  for (const row of auditLogs) {
    const details = safeJsonParse(row.details);
    const stableBotId = row.bot_id ? botSlotMap.get(row.bot_id) || null : null;
    const rawSubscriptionId =
      normalizeSubscriptionId(details?.subscriptionId) ||
      normalizeSubscriptionId(details?.subId) ||
      null;
    const rawLicenseCode =
      normalizeIdentifier(details?.code) ||
      normalizeIdentifier(details?.licenseCode) ||
      null;
    const subscriptionId =
      rawSubscriptionId && subscriptionIds.has(rawSubscriptionId)
        ? rawSubscriptionId
        : null;
    const licenseCode =
      rawLicenseCode && licenseCodeIds.has(rawLicenseCode)
        ? rawLicenseCode
        : null;
    const targetType = deriveAuditTargetType({
      stableBotId,
      subscriptionId,
      licenseCode,
    });
    const targetId = stableBotId || subscriptionId || licenseCode || null;

    insert.run(
      row.id,
      row.user_id || null,
      deriveActorRole(row.user_id, ownerIds),
      row.action,
      targetType,
      targetId,
      subscriptionId,
      stableBotId,
      null,
      licenseCode,
      row.status === "failed" ? "failed" : "success",
      `${row.category}: ${row.action}`,
      row.details || null,
      null,
      row.timestamp || new Date().toISOString(),
    );
  }
}

function backfillNotifications(db, notifications, botSlotMap, subscriptionIds) {
  const insert = db.prepare(
    `INSERT INTO notifications_v2 (
       id,
       user_id,
       type,
       status,
       subscription_id,
       bot_id,
       payload_json,
       failure_reason,
       created_at,
       sent_at,
       read_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  for (const row of notifications) {
    const userId = row.user_id || row.owner_id || "system";
    const payload = JSON.stringify({
      ownerId: row.owner_id || null,
      serverId: row.server_id || null,
      details: safeJsonParse(row.details),
    });

    insert.run(
      row.id,
      userId,
      row.type,
      row.read_at ? "read" : "sent",
      subscriptionIds.has(row.subscription_id) ? row.subscription_id : null,
      row.bot_id ? botSlotMap.get(row.bot_id) || null : null,
      payload,
      null,
      row.created_at || new Date().toISOString(),
      row.created_at || new Date().toISOString(),
      row.read_at || null,
    );
  }
}

function resolveBotToken(bot, tokensById, tokensByAssignedBotId, tokensByClientId) {
  const explicitToken =
    bot.token_id !== null && bot.token_id !== undefined
      ? tokensById.get(bot.token_id)
      : null;
  if (explicitToken) return explicitToken;

  const assignedToken = tokensByAssignedBotId.get(bot.bot_id);
  if (assignedToken) return assignedToken;

  return tokensByClientId.get(bot.bot_id) || null;
}

function deriveDesiredState(subscription, token) {
  const status = normalizeSubscriptionStatus(subscription.status);
  if (status !== "active") {
    return "stopped";
  }

  const subscriptionEndsAt = new Date(subscription.end_date || subscription.ends_at);
  if (Number.isNaN(subscriptionEndsAt.getTime())) {
    return "stopped";
  }

  const tokenState = normalizeTokenState(token);
  if (tokenState !== "assigned") {
    return "stopped";
  }

  return subscriptionEndsAt.getTime() > Date.now() ? "running" : "stopped";
}

function normalizeSubscriptionStatus(status) {
  switch (String(status || "").toLowerCase()) {
    case "suspended":
      return "frozen";
    case "cancelled":
      return "cancelled";
    case "expired":
      return "expired";
    case "pending":
      return "pending";
    default:
      return "active";
  }
}

function normalizeTokenState(row, assignedTokenIds = new Set()) {
  const rawStatus = String(row.status || "").toLowerCase();
  if (rawStatus === "disabled") return "disabled";
  if (rawStatus === "revoked") return "revoked";
  if (rawStatus === "broken") return "broken";
  if (Number(row.is_valid) === 0) return "broken";
  if (assignedTokenIds.has(row.id)) return "assigned";
  return "available";
}

function normalizeLicenseStatus(row) {
  const status = String(row.status || "").toLowerCase();
  if (status === "disabled") return "disabled";
  if (status === "used" || Number(row.used_count) >= Number(row.max_uses || 0)) {
    return "exhausted";
  }
  if (status === "expired") return "disabled";
  return "active";
}

function normalizeLicenseOperation(operation) {
  const normalized = String(operation || "").toLowerCase();
  if (
    normalized === "create_subscription" ||
    normalized === "extend_subscription" ||
    normalized === "restore_subscription" ||
    normalized === "scale_subscription"
  ) {
    return normalized;
  }

  if (normalized.includes("extend")) {
    return "extend_subscription";
  }

  return "create_subscription";
}

function deriveAuditTargetType({ stableBotId, subscriptionId, licenseCode }) {
  if (stableBotId) return "bot";
  if (subscriptionId) return "subscription";
  if (licenseCode) return "license";
  return "system";
}

function deriveActorRole(userId, ownerIds) {
  if (!userId) return "system";
  return ownerIds.has(String(userId)) ? "system_owner" : null;
}

function buildStableBotId(subscriptionId, slotIndex) {
  return `${subscriptionId}::slot:${slotIndex}`;
}

function normalizeKeyVersion(value) {
  const digits = String(value || "").match(/\d+/)?.[0];
  if (!digits) {
    throw new Error(`Unsupported token key version: ${value}`);
  }
  return Number(digits);
}

function splitEncryptedEnvelope(encryptedToken) {
  const [version, iv, authTag, ciphertext] = String(encryptedToken || "").split(
    ":",
    4,
  );
  if (version !== "v1" || !iv || !authTag || !ciphertext) {
    return null;
  }

  return { iv, authTag, ciphertext };
}

function loadOwnerIds(db) {
  const systemSettings = db
    .prepare("SELECT value_text FROM system_settings WHERE key = 'system.owner_ids'")
    .get();
  if (!systemSettings?.value_text) {
    return new Set();
  }

  try {
    const parsed = JSON.parse(systemSettings.value_text);
    if (Array.isArray(parsed)) {
      return new Set(parsed.map((value) => String(value)));
    }
  } catch {
    return new Set();
  }

  return new Set();
}

function assertV2TablesExist(db) {
  const tables = new Set(
    db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all()
      .map((row) => row.name),
  );

  for (const tableName of [
    "system_settings_v2",
    "subscriptions_v2",
    "subscription_admins_v2",
    "tokens_v2",
    "bots_v2",
    "bot_profiles_v2",
    "license_codes_v2",
    "license_usage_v2",
    "audit_logs_v2",
    "notifications_v2",
  ]) {
    if (!tables.has(tableName)) {
      throw new Error(`Missing required v2 table: ${tableName}`);
    }
  }
}

function groupBy(rows, key) {
  const groups = new Map();
  for (const row of rows) {
    const groupKey = row[key];
    if (!groups.has(groupKey)) {
      groups.set(groupKey, []);
    }
    groups.get(groupKey).push(row);
  }
  return groups;
}

function buildMapByKey(rows, key) {
  const map = new Map();
  for (const row of rows) {
    const mapKey = row[key];
    if (mapKey !== null && mapKey !== undefined && !map.has(mapKey)) {
      map.set(mapKey, row);
    }
  }
  return map;
}

function safeJsonParse(value) {
  if (!value || typeof value !== "string") return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function normalizeIdentifier(value) {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  return normalized === "" ? null : normalized;
}

function normalizeSubscriptionId(value) {
  const normalized = normalizeIdentifier(value);
  if (!normalized) return null;
  return normalized.startsWith("sub_") ? normalized : null;
}

function normalizeBooleanInt(value) {
  return Number(value) === 1 ? 1 : 0;
}

function ensureExists(targetPath, message) {
  if (!fs.existsSync(targetPath)) {
    throw new Error(`${message}: ${targetPath}`);
  }
}

main();
