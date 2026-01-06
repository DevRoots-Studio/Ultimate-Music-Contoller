/**
 * Constants - Application-wide constant values
 */

export const SUBSCRIPTION_STATUS = {
  ACTIVE: "active",
  EXPIRED: "expired",
  SUSPENDED: "suspended",
  PENDING: "pending",
};

export const SUBCONTROLLER_STATUS = {
  ONLINE: "online",
  OFFLINE: "offline",
  STARTING: "starting",
  ERROR: "error",
};

export const BOT_STATUS = {
  ONLINE: "online",
  OFFLINE: "offline",
  CONNECTING: "connecting",
  DISCONNECTED: "disconnected",
};

export const DURATION_UNITS = {
  m: "minutes",
  h: "hours",
  d: "days",
  w: "weeks",
  mo: "months",
  y: "years",
};

export const CODE_STATUS = {
  ACTIVE: "active",
  USED: "used",
  EXPIRED: "expired",
  DISABLED: "disabled",
};

export const NOTIFICATION_TYPES = {
  BOT_CREATED: "bot_created",
  SUBSCRIPTION_EXTENDED: "subscription_extended",
  SUBSCRIPTION_EXPIRED: "subscription_expired",
  SUBSCRIPTION_EXPIRING: "subscription_expiring",
  BOT_REMOVED: "bot_removed",
  SUBCONTROLLER_ERROR: "subcontroller_error",
};

export const LOG_LEVELS = {
  DEBUG: 0,
  INFO: 1,
  WARN: 2,
  ERROR: 3,
};

export const EMBED_LIMITS = {
  TITLE: 256,
  DESCRIPTION: 4096,
  FIELDS: 25,
  FIELD_NAME: 256,
  FIELD_VALUE: 1024,
  FOOTER: 2048,
  AUTHOR: 256,
};

export default {
  SUBSCRIPTION_STATUS,
  SUBCONTROLLER_STATUS,
  BOT_STATUS,
  DURATION_UNITS,
  CODE_STATUS,
  NOTIFICATION_TYPES,
  LOG_LEVELS,
  EMBED_LIMITS,
};
