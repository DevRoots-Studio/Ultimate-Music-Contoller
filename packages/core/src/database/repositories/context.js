import db from "../SQLiteService.js";

/**
 * Turns the IDs that came with an event into IDs that exist, because log rows have foreign keys and
 * an event often arrives after its bot or subscription was deleted.
 */
export function findContext({ subscriptionId = null, botId = null, licenseCode = null }) {
  const bot = botId
    ? db.get("SELECT id, subscription_id FROM bots WHERE discord_client_id = ? OR id = ?", [
        botId,
        botId,
      ])
    : null;
  const subscription = subscriptionId
    ? db.get("SELECT id FROM subscriptions WHERE id = ?", [subscriptionId])
    : null;
  const license = licenseCode
    ? db.get("SELECT code FROM license_codes WHERE code = ?", [licenseCode])
    : null;
  return {
    botRecordId: bot?.id ?? null,
    subscriptionId: subscription?.id ?? bot?.subscription_id ?? null,
    licenseCode: license?.code ?? null,
  };
}
