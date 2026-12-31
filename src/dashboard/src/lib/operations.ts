import type { AuthMode, SectionId } from "./types";

type RawFieldValue = string | string[];

export type FieldOption = {
  value: string;
  label: string;
};

export type FieldDefinition = {
  name: string;
  label: string;
  kind:
    | "text"
    | "number"
    | "password"
    | "textarea"
    | "json"
    | "select"
    | "multi-select"
    | "datetime-local";
  description?: string;
  placeholder?: string;
  required?: boolean;
  defaultValue?: string | number | string[];
  options?: FieldOption[];
  min?: number;
  step?: number;
  parse?: (raw: RawFieldValue) => unknown;
};

type ParsedValues = Record<string, unknown>;

export type OperationDefinition = {
  id: string;
  sectionId: Exclude<SectionId, "overview" | "auth">;
  label: string;
  description: string;
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  tone?: "default" | "destructive";
  hint?: string;
  authMode?: AuthMode | "none";
  fields: FieldDefinition[];
  buildPath: (values: ParsedValues) => string;
  buildQuery?: (
    values: ParsedValues,
  ) => Record<string, string | number | boolean | null | undefined>;
  buildBody?: (values: ParsedValues) => unknown;
};

export type OperationFormState = Record<string, string | string[]>;

function asText(raw: RawFieldValue) {
  return Array.isArray(raw) ? raw.join(",") : raw;
}

function optionalText() {
  return (raw: RawFieldValue) => {
    const value = asText(raw).trim();
    return value === "" ? undefined : value;
  };
}

function requiredText(label: string) {
  return (raw: RawFieldValue) => {
    const value = asText(raw).trim();
    if (value === "") {
      throw new Error(`${label} is required.`);
    }

    return value;
  };
}

function optionalNumber(label: string, minimum?: number) {
  return (raw: RawFieldValue) => {
    const value = asText(raw).trim();
    if (value === "") {
      return undefined;
    }

    const parsed = Number(value);
    if (!Number.isFinite(parsed)) {
      throw new Error(`${label} must be a valid number.`);
    }

    if (minimum !== undefined && parsed < minimum) {
      throw new Error(`${label} must be at least ${minimum}.`);
    }

    return parsed;
  };
}

function requiredNumber(label: string, minimum?: number) {
  return (raw: RawFieldValue) => {
    const parsed = optionalNumber(label, minimum)(raw);
    if (parsed === undefined) {
      throw new Error(`${label} is required.`);
    }

    return parsed;
  };
}

function optionalDateTime(label: string) {
  return (raw: RawFieldValue) => {
    const value = asText(raw).trim();
    if (value === "") {
      return undefined;
    }

    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) {
      throw new Error(`${label} must be a valid date and time.`);
    }

    return parsed.toISOString();
  };
}

function requiredDateTime(label: string) {
  return (raw: RawFieldValue) => {
    const parsed = optionalDateTime(label)(raw);
    if (!parsed) {
      throw new Error(`${label} is required.`);
    }

    return parsed;
  };
}

function requiredJson(label: string) {
  return (raw: RawFieldValue) => {
    const value = asText(raw).trim();
    if (value === "") {
      throw new Error(`${label} is required.`);
    }

    try {
      return JSON.parse(value);
    } catch {
      throw new Error(`${label} must be valid JSON.`);
    }
  };
}

function multiSelect(label: string, required = false) {
  return (raw: RawFieldValue) => {
    const values = Array.isArray(raw) ? raw : raw.trim() === "" ? [] : [raw];
    if (required && values.length === 0) {
      throw new Error(`${label} requires at least one selection.`);
    }

    return values;
  };
}

function textField(
  name: string,
  label: string,
  options: Partial<FieldDefinition> = {},
): FieldDefinition {
  return {
    name,
    label,
    kind: "text",
    required: true,
    parse: requiredText(label),
    ...options,
  };
}

function optionalTextField(
  name: string,
  label: string,
  options: Partial<FieldDefinition> = {},
): FieldDefinition {
  return {
    name,
    label,
    kind: "text",
    required: false,
    parse: optionalText(),
    ...options,
  };
}

function passwordField(
  name: string,
  label: string,
  options: Partial<FieldDefinition> = {},
): FieldDefinition {
  return {
    name,
    label,
    kind: "password",
    required: true,
    parse: requiredText(label),
    ...options,
  };
}

function numberField(
  name: string,
  label: string,
  options: Partial<FieldDefinition> & {
    minimum?: number;
    required?: boolean;
  } = {},
): FieldDefinition {
  const minimum = options.minimum ?? options.min;
  return {
    name,
    label,
    kind: "number",
    min: minimum,
    step: options.step ?? 1,
    required: options.required ?? true,
    parse:
      options.required === false
        ? optionalNumber(label, minimum)
        : requiredNumber(label, minimum),
    ...options,
  };
}

function selectField(
  name: string,
  label: string,
  options: FieldOption[],
  extra: Partial<FieldDefinition> = {},
): FieldDefinition {
  return {
    name,
    label,
    kind: "select",
    options,
    required: true,
    parse: requiredText(label),
    ...extra,
  };
}

function multiSelectField(
  name: string,
  label: string,
  options: FieldOption[],
  extra: Partial<FieldDefinition> = {},
): FieldDefinition {
  return {
    name,
    label,
    kind: "multi-select",
    options,
    required: extra.required ?? false,
    defaultValue: [],
    parse: multiSelect(label, extra.required ?? false),
    ...extra,
  };
}

function jsonField(
  name: string,
  label: string,
  options: Partial<FieldDefinition> = {},
): FieldDefinition {
  return {
    name,
    label,
    kind: "json",
    required: true,
    parse: requiredJson(label),
    ...options,
  };
}

function datetimeField(
  name: string,
  label: string,
  options: Partial<FieldDefinition> & { required?: boolean } = {},
): FieldDefinition {
  return {
    name,
    label,
    kind: "datetime-local",
    required: options.required ?? true,
    parse:
      options.required === false
        ? optionalDateTime(label)
        : requiredDateTime(label),
    ...options,
  };
}

function definedRecord(record: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(record).filter(([, value]) => value !== undefined),
  );
}

function requireBodyFields(record: Record<string, unknown>, label: string) {
  const body = definedRecord(record);
  if (Object.keys(body).length === 0) {
    throw new Error(`${label} requires at least one field.`);
  }

  return body;
}

export const ROLE_OPTIONS: FieldOption[] = [
  { value: "owner", label: "owner" },
  { value: "admin", label: "admin" },
  { value: "viewer", label: "viewer" },
];

export const PERMISSION_OPTIONS: FieldOption[] = [
  { value: "system.subscription.manage", label: "system.subscription.manage" },
  { value: "system.token.manage", label: "system.token.manage" },
  { value: "system.bot.manage", label: "system.bot.manage" },
  { value: "system.profile.manage", label: "system.profile.manage" },
  { value: "system.license.manage", label: "system.license.manage" },
  { value: "system.audit.read", label: "system.audit.read" },
  { value: "system.notifications.manage", label: "system.notifications.manage" },
  { value: "system.reset.execute", label: "system.reset.execute" },
  { value: "system.settings.manage", label: "system.settings.manage" },
  { value: "subscription.manage", label: "subscription.manage" },
  { value: "subscription.profile.manage", label: "subscription.profile.manage" },
  { value: "subscription.bot.operate", label: "subscription.bot.operate" },
  { value: "system.user.manage", label: "system.user.manage" },
  { value: "system.service.manage", label: "system.service.manage" },
];

export const PROFILE_CLEAR_OPTIONS: FieldOption[] = [
  { value: "name", label: "name" },
  { value: "avatarUrl", label: "avatarUrl" },
  { value: "bannerUrl", label: "bannerUrl" },
  { value: "statusText", label: "statusText" },
  { value: "activity", label: "activity" },
  { value: "permChannelId", label: "permChannelId" },
  { value: "tempChannelId", label: "tempChannelId" },
  { value: "controlPanelImageUrl", label: "controlPanelImageUrl" },
];

export const SYSTEM_RESET_OPTIONS: FieldOption[] = [
  { value: "all", label: "all" },
  { value: "subscriptions", label: "subscriptions" },
  { value: "tokens", label: "tokens" },
  { value: "licenses", label: "licenses" },
  { value: "notifications", label: "notifications" },
  { value: "audit", label: "audit" },
];

export const TOKEN_STATE_OPTIONS: FieldOption[] = [
  { value: "active", label: "active" },
  { value: "broken", label: "broken" },
  { value: "disabled", label: "disabled" },
  { value: "revoked", label: "revoked" },
];

export const STATUS_OPTIONS: FieldOption[] = [
  { value: "active", label: "active" },
  { value: "disabled", label: "disabled" },
];

export const API_OPERATIONS: OperationDefinition[] = [
  {
    id: "users-list",
    sectionId: "users",
    label: "List users",
    description: "Owner-only listing of every API user record.",
    method: "GET",
    fields: [],
    buildPath: () => "users",
  },
  {
    id: "users-get",
    sectionId: "users",
    label: "Get user",
    description: "Inspect one Discord user by ID.",
    method: "GET",
    fields: [textField("discordUserId", "Discord user ID")],
    buildPath: (values) => `users/${values.discordUserId as string}`,
  },
  {
    id: "users-role",
    sectionId: "users",
    label: "Update role",
    description: "Change the user role that the API stores for a Discord account.",
    method: "PATCH",
    fields: [
      textField("discordUserId", "Discord user ID"),
      selectField("role", "Role", ROLE_OPTIONS, { defaultValue: "viewer" }),
    ],
    buildPath: (values) => `users/${values.discordUserId as string}/role`,
    buildBody: (values) => ({
      role: values.role,
    }),
  },
  {
    id: "service-list",
    sectionId: "service-accounts",
    label: "List service accounts",
    description: "Owner-only listing for all machine identities.",
    method: "GET",
    fields: [],
    buildPath: () => "service-accounts",
  },
  {
    id: "service-get",
    sectionId: "service-accounts",
    label: "Get service account",
    description: "Inspect a single service account record.",
    method: "GET",
    fields: [textField("id", "Service account ID")],
    buildPath: (values) => `service-accounts/${values.id as string}`,
  },
  {
    id: "service-create",
    sectionId: "service-accounts",
    label: "Create service account",
    description: "Provision a new HMAC client and return its shared secret.",
    method: "POST",
    fields: [
      textField("id", "Service account ID", {
        placeholder: "svc-admin",
      }),
      textField("name", "Display name"),
      selectField("role", "Role", ROLE_OPTIONS, { defaultValue: "viewer" }),
      multiSelectField("permissions", "Permissions", PERMISSION_OPTIONS),
    ],
    buildPath: () => "service-accounts",
    buildBody: (values) => ({
      id: values.id,
      name: values.name,
      role: values.role,
      permissions: values.permissions,
    }),
  },
  {
    id: "service-update",
    sectionId: "service-accounts",
    label: "Update service account",
    description: "Replace the role, status, or explicit permission set.",
    method: "PATCH",
    fields: [
      textField("id", "Service account ID"),
      textField("name", "Display name"),
      selectField("role", "Role", ROLE_OPTIONS, { defaultValue: "viewer" }),
      selectField("status", "Status", STATUS_OPTIONS, { defaultValue: "active" }),
      multiSelectField("permissions", "Permissions", PERMISSION_OPTIONS),
    ],
    buildPath: (values) => `service-accounts/${values.id as string}`,
    buildBody: (values) => ({
      name: values.name,
      role: values.role,
      status: values.status,
      permissions: values.permissions,
    }),
  },
  {
    id: "service-rotate",
    sectionId: "service-accounts",
    label: "Rotate secret",
    description: "Issue a fresh shared secret for an existing service account.",
    method: "POST",
    fields: [textField("id", "Service account ID")],
    buildPath: (values) => `service-accounts/${values.id as string}/rotate-secret`,
  },
  {
    id: "service-delete",
    sectionId: "service-accounts",
    label: "Delete service account",
    description: "Remove a service account and invalidate future signed requests.",
    method: "DELETE",
    tone: "destructive",
    fields: [textField("id", "Service account ID")],
    buildPath: (values) => `service-accounts/${values.id as string}`,
  },
  {
    id: "settings-list",
    sectionId: "settings",
    label: "List settings",
    description: "Read the full key/value setting registry.",
    method: "GET",
    fields: [],
    buildPath: () => "settings",
  },
  {
    id: "settings-get",
    sectionId: "settings",
    label: "Get setting",
    description: "Fetch one setting by key.",
    method: "GET",
    fields: [textField("key", "Setting key")],
    buildPath: (values) => `settings/${values.key as string}`,
  },
  {
    id: "settings-upsert",
    sectionId: "settings",
    label: "Upsert setting",
    description: "Write any JSON-compatible value under a key.",
    method: "PUT",
    fields: [
      textField("key", "Setting key"),
      jsonField("value", "JSON value", {
        placeholder: '{"enabled":true}',
        defaultValue: '{"enabled": true}',
      }),
    ],
    buildPath: (values) => `settings/${values.key as string}`,
    buildBody: (values) => ({
      value: values.value,
    }),
  },
  {
    id: "settings-delete",
    sectionId: "settings",
    label: "Delete setting",
    description: "Remove a key from the settings table.",
    method: "DELETE",
    tone: "destructive",
    fields: [textField("key", "Setting key")],
    buildPath: (values) => `settings/${values.key as string}`,
  },
  {
    id: "tokens-list",
    sectionId: "tokens",
    label: "List tokens",
    description: "Read the token inventory with an optional filter value.",
    method: "GET",
    fields: [
      optionalTextField("filter", "Filter", {
        defaultValue: "all",
        placeholder: "all",
      }),
    ],
    buildPath: () => "tokens",
    buildQuery: (values) => ({
      filter: values.filter as string | undefined,
    }),
  },
  {
    id: "tokens-pool",
    sectionId: "tokens",
    label: "Pool health",
    description: "Inspect aggregate token availability and health.",
    method: "GET",
    fields: [],
    buildPath: () => "tokens/pool-health",
  },
  {
    id: "tokens-get",
    sectionId: "tokens",
    label: "Inspect token",
    description: "Inspect one token selector or client ID.",
    method: "GET",
    fields: [textField("tokenSelector", "Token selector")],
    buildPath: (values) => `tokens/${values.tokenSelector as string}`,
  },
  {
    id: "tokens-create",
    sectionId: "tokens",
    label: "Create token",
    description: "Add a new bot token to the inventory.",
    method: "POST",
    fields: [
      textField("clientId", "Client ID"),
      passwordField("token", "Bot token"),
      optionalTextField("notes", "Notes", {
        placeholder: "seed token",
      }),
    ],
    buildPath: () => "tokens",
    buildBody: (values) => ({
      clientId: values.clientId,
      token: values.token,
      notes: values.notes ?? null,
    }),
  },
  {
    id: "tokens-secret",
    sectionId: "tokens",
    label: "Replace secret",
    description: "Replace the stored token secret without restarting the assigned bot.",
    method: "PATCH",
    fields: [
      textField("tokenSelector", "Token selector"),
      passwordField("token", "New bot token"),
    ],
    buildPath: (values) => `tokens/${values.tokenSelector as string}/secret`,
    buildBody: (values) => ({
      token: values.token,
    }),
  },
  {
    id: "tokens-rotate",
    sectionId: "tokens",
    label: "Rotate token",
    description: "Replace the stored secret and restart the assigned bot.",
    method: "POST",
    fields: [
      textField("tokenSelector", "Token selector"),
      passwordField("token", "New bot token"),
    ],
    buildPath: (values) => `tokens/${values.tokenSelector as string}/rotate`,
    buildBody: (values) => ({
      token: values.token,
    }),
  },
  {
    id: "tokens-state",
    sectionId: "tokens",
    label: "Set token state",
    description: "Move a token between active, broken, disabled, and revoked.",
    method: "PATCH",
    fields: [
      textField("tokenSelector", "Token selector"),
      selectField("state", "State", TOKEN_STATE_OPTIONS, {
        defaultValue: "active",
      }),
    ],
    buildPath: (values) => `tokens/${values.tokenSelector as string}/state`,
    buildBody: (values) => ({
      state: values.state,
    }),
  },
  {
    id: "tokens-delete",
    sectionId: "tokens",
    label: "Delete token",
    description: "Remove a token from inventory.",
    method: "DELETE",
    tone: "destructive",
    fields: [textField("tokenSelector", "Token selector")],
    buildPath: (values) => `tokens/${values.tokenSelector as string}`,
  },
  {
    id: "tokens-revoke",
    sectionId: "tokens",
    label: "Revoke token",
    description: "Mark a token as revoked without deleting the record.",
    method: "POST",
    tone: "destructive",
    fields: [textField("tokenSelector", "Token selector")],
    buildPath: (values) => `tokens/${values.tokenSelector as string}/revoke`,
  },
  {
    id: "tokens-reassign",
    sectionId: "tokens",
    label: "Reassign token",
    description: "Bind a token to a different bot identity.",
    method: "POST",
    fields: [
      textField("tokenSelector", "Token selector"),
      textField("botId", "Target bot ID"),
    ],
    buildPath: (values) => `tokens/${values.tokenSelector as string}/reassign`,
    buildBody: (values) => ({
      botId: values.botId,
    }),
  },
  {
    id: "tokens-swap",
    sectionId: "tokens",
    label: "Swap tokens",
    description: "Swap the stored credentials between two token selectors.",
    method: "POST",
    fields: [
      textField("firstTokenSelector", "First token selector"),
      textField("secondTokenSelector", "Second token selector"),
    ],
    buildPath: () => "tokens/swap",
    buildBody: (values) => ({
      firstTokenSelector: values.firstTokenSelector,
      secondTokenSelector: values.secondTokenSelector,
    }),
  },
  {
    id: "subscriptions-list",
    sectionId: "subscriptions",
    label: "List subscriptions",
    description: "Read visible subscriptions for the current actor.",
    method: "GET",
    fields: [],
    buildPath: () => "subscriptions",
  },
  {
    id: "subscriptions-get",
    sectionId: "subscriptions",
    label: "Get subscription",
    description: "Inspect one subscription by ID.",
    method: "GET",
    fields: [textField("subscriptionId", "Subscription ID")],
    buildPath: (values) => `subscriptions/${values.subscriptionId as string}`,
  },
  {
    id: "subscriptions-create",
    sectionId: "subscriptions",
    label: "Create subscription",
    description: "Provision a new guild subscription.",
    method: "POST",
    fields: [
      textField("ownerUserId", "Owner user ID"),
      textField("guildId", "Guild ID"),
      numberField("maxBots", "Max bots", { minimum: 1, defaultValue: 1 }),
      datetimeField("startsAt", "Starts at"),
      datetimeField("endsAt", "Ends at"),
      optionalTextField("prefix", "Prefix", {
        placeholder: "!",
      }),
    ],
    buildPath: () => "subscriptions",
    buildBody: (values) => ({
      ownerUserId: values.ownerUserId,
      guildId: values.guildId,
      maxBots: values.maxBots,
      startsAt: values.startsAt,
      endsAt: values.endsAt,
      prefix: values.prefix,
    }),
  },
  {
    id: "subscriptions-update",
    sectionId: "subscriptions",
    label: "Update subscription",
    description: "Patch owner, max bot count, or prefix.",
    method: "PATCH",
    fields: [
      textField("subscriptionId", "Subscription ID"),
      optionalTextField("prefix", "Prefix"),
      numberField("maxBots", "Max bots", {
        minimum: 1,
        required: false,
      }),
      optionalTextField("ownerUserId", "Owner user ID"),
    ],
    buildPath: (values) => `subscriptions/${values.subscriptionId as string}`,
    buildBody: (values) =>
      requireBodyFields(
        {
          prefix: values.prefix,
          maxBots: values.maxBots,
          ownerUserId: values.ownerUserId,
        },
        "Subscription update",
      ),
  },
  {
    id: "subscriptions-delete",
    sectionId: "subscriptions",
    label: "Delete subscription",
    description: "Delete a subscription and related associations.",
    method: "DELETE",
    tone: "destructive",
    fields: [textField("subscriptionId", "Subscription ID")],
    buildPath: (values) => `subscriptions/${values.subscriptionId as string}`,
  },
  {
    id: "subscriptions-extend",
    sectionId: "subscriptions",
    label: "Extend subscription",
    description: "Increase the subscription term by a duration like 1d or 2h.",
    method: "POST",
    fields: [
      textField("subscriptionId", "Subscription ID"),
      textField("duration", "Duration", {
        placeholder: "1d",
      }),
    ],
    buildPath: (values) => `subscriptions/${values.subscriptionId as string}/extend`,
    buildBody: (values) => ({
      duration: values.duration,
    }),
  },
  {
    id: "subscriptions-reduce",
    sectionId: "subscriptions",
    label: "Reduce subscription",
    description: "Reduce the subscription term by a duration like 1h.",
    method: "POST",
    fields: [
      textField("subscriptionId", "Subscription ID"),
      textField("duration", "Duration", {
        placeholder: "1h",
      }),
    ],
    buildPath: (values) => `subscriptions/${values.subscriptionId as string}/reduce`,
    buildBody: (values) => ({
      duration: values.duration,
    }),
  },
  {
    id: "subscriptions-freeze",
    sectionId: "subscriptions",
    label: "Freeze subscription",
    description: "Freeze the subscription clock.",
    method: "POST",
    fields: [textField("subscriptionId", "Subscription ID")],
    buildPath: (values) => `subscriptions/${values.subscriptionId as string}/freeze`,
  },
  {
    id: "subscriptions-unfreeze",
    sectionId: "subscriptions",
    label: "Unfreeze subscription",
    description: "Resume a frozen subscription.",
    method: "POST",
    fields: [textField("subscriptionId", "Subscription ID")],
    buildPath: (values) => `subscriptions/${values.subscriptionId as string}/unfreeze`,
  },
  {
    id: "subscriptions-cancel",
    sectionId: "subscriptions",
    label: "Cancel subscription",
    description: "Mark a subscription as cancelled.",
    method: "POST",
    fields: [textField("subscriptionId", "Subscription ID")],
    buildPath: (values) => `subscriptions/${values.subscriptionId as string}/cancel`,
  },
  {
    id: "subscriptions-restore",
    sectionId: "subscriptions",
    label: "Restore subscription",
    description: "Restore a cancelled subscription, optionally with a custom duration.",
    method: "POST",
    fields: [
      textField("subscriptionId", "Subscription ID"),
      optionalTextField("duration", "Duration", {
        placeholder: "7d",
      }),
    ],
    buildPath: (values) => `subscriptions/${values.subscriptionId as string}/restore`,
    buildBody: (values) => ({
      ...(values.duration ? { duration: values.duration } : {}),
    }),
  },
  {
    id: "subscriptions-add-admin",
    sectionId: "subscriptions",
    label: "Add subscription admin",
    description: "Grant a user subscription-level administrative access.",
    method: "POST",
    fields: [
      textField("subscriptionId", "Subscription ID"),
      textField("userId", "User ID"),
    ],
    buildPath: (values) => `subscriptions/${values.subscriptionId as string}/admins`,
    buildBody: (values) => ({
      userId: values.userId,
    }),
  },
  {
    id: "subscriptions-remove-admin",
    sectionId: "subscriptions",
    label: "Remove subscription admin",
    description: "Remove a user from the subscription admin set.",
    method: "DELETE",
    tone: "destructive",
    fields: [
      textField("subscriptionId", "Subscription ID"),
      textField("userId", "User ID"),
    ],
    buildPath: (values) =>
      `subscriptions/${values.subscriptionId as string}/admins/${values.userId as string}`,
  },
  {
    id: "bots-list",
    sectionId: "bots",
    label: "List bots",
    description: "List visible bots for the current actor.",
    method: "GET",
    fields: [],
    buildPath: () => "bots",
  },
  {
    id: "bots-get",
    sectionId: "bots",
    label: "Get bot",
    description: "Inspect a bot by ID.",
    method: "GET",
    fields: [textField("botId", "Bot ID")],
    buildPath: (values) => `bots/${values.botId as string}`,
  },
  {
    id: "bots-create",
    sectionId: "bots",
    label: "Create bot",
    description: "Allocate bots into a subscription.",
    method: "POST",
    fields: [
      textField("subscriptionId", "Subscription ID"),
      numberField("quantity", "Quantity", {
        minimum: 1,
        defaultValue: 1,
      }),
    ],
    buildPath: () => "bots",
    buildBody: (values) => ({
      subscriptionId: values.subscriptionId,
      quantity: values.quantity,
    }),
  },
  {
    id: "bots-delete",
    sectionId: "bots",
    label: "Delete bot",
    description: "Destroy a bot identity and release its token.",
    method: "DELETE",
    tone: "destructive",
    fields: [textField("botId", "Bot ID")],
    buildPath: (values) => `bots/${values.botId as string}`,
  },
  {
    id: "bots-start",
    sectionId: "bots",
    label: "Start bot",
    description: "Start the specified bot process.",
    method: "POST",
    fields: [textField("botId", "Bot ID")],
    buildPath: (values) => `bots/${values.botId as string}/start`,
  },
  {
    id: "bots-stop",
    sectionId: "bots",
    label: "Stop bot",
    description: "Stop the specified bot process.",
    method: "POST",
    fields: [textField("botId", "Bot ID")],
    buildPath: (values) => `bots/${values.botId as string}/stop`,
  },
  {
    id: "bots-restart",
    sectionId: "bots",
    label: "Restart bot",
    description: "Restart the specified bot process.",
    method: "POST",
    fields: [textField("botId", "Bot ID")],
    buildPath: (values) => `bots/${values.botId as string}/restart`,
  },
  {
    id: "bots-force-stop",
    sectionId: "bots",
    label: "Force stop bot",
    description: "Hard-stop a bot process.",
    method: "POST",
    tone: "destructive",
    fields: [textField("botId", "Bot ID")],
    buildPath: (values) => `bots/${values.botId as string}/force-stop`,
  },
  {
    id: "bots-move",
    sectionId: "bots",
    label: "Move bot",
    description: "Move a bot to another subscription.",
    method: "POST",
    fields: [
      textField("botId", "Bot ID"),
      textField("targetSubscriptionId", "Target subscription ID"),
    ],
    buildPath: (values) => `bots/${values.botId as string}/move`,
    buildBody: (values) => ({
      targetSubscriptionId: values.targetSubscriptionId,
    }),
  },
  {
    id: "bots-replace-identity",
    sectionId: "bots",
    label: "Replace identity",
    description: "Replace a bot identity with another bot ID.",
    method: "POST",
    fields: [
      textField("botId", "Bot ID"),
      textField("replacementBotId", "Replacement bot ID"),
    ],
    buildPath: (values) => `bots/${values.botId as string}/replace-identity`,
    buildBody: (values) => ({
      replacementBotId: values.replacementBotId,
    }),
  },
  {
    id: "bots-swap-identities",
    sectionId: "bots",
    label: "Swap identities",
    description: "Swap two bot identities in one operation.",
    method: "POST",
    fields: [
      textField("firstBotId", "First bot ID"),
      textField("secondBotId", "Second bot ID"),
    ],
    buildPath: () => "bots/swap-identities",
    buildBody: (values) => ({
      firstBotId: values.firstBotId,
      secondBotId: values.secondBotId,
    }),
  },
  {
    id: "profiles-get",
    sectionId: "profiles",
    label: "Get profile",
    description: "Inspect the profile payload for a bot.",
    method: "GET",
    fields: [textField("botId", "Bot ID")],
    buildPath: (values) => `profiles/${values.botId as string}`,
  },
  {
    id: "profiles-update",
    sectionId: "profiles",
    label: "Update profile",
    description: "Patch any subset of the bot profile fields.",
    method: "PATCH",
    fields: [
      textField("botId", "Bot ID"),
      optionalTextField("name", "Display name"),
      optionalTextField("avatarUrl", "Avatar URL"),
      optionalTextField("bannerUrl", "Banner URL"),
      optionalTextField("statusText", "Status text"),
      optionalTextField("activity", "Activity"),
      optionalTextField("permChannelId", "Permanent channel ID"),
      optionalTextField("tempChannelId", "Temporary channel ID"),
      optionalTextField("controlPanelImageUrl", "Control panel image URL"),
    ],
    buildPath: (values) => `profiles/${values.botId as string}`,
    buildBody: (values) =>
      requireBodyFields(
        {
          name: values.name,
          avatarUrl: values.avatarUrl,
          bannerUrl: values.bannerUrl,
          statusText: values.statusText,
          activity: values.activity,
          permChannelId: values.permChannelId,
          tempChannelId: values.tempChannelId,
          controlPanelImageUrl: values.controlPanelImageUrl,
        },
        "Profile update",
      ),
  },
  {
    id: "profiles-clear",
    sectionId: "profiles",
    label: "Clear profile fields",
    description: "Clear one or more profile fields from a bot.",
    method: "POST",
    fields: [
      textField("botId", "Bot ID"),
      multiSelectField("fields", "Fields", PROFILE_CLEAR_OPTIONS, {
        required: true,
      }),
    ],
    buildPath: (values) => `profiles/${values.botId as string}/clear`,
    buildBody: (values) => ({
      fields: values.fields,
    }),
  },
  {
    id: "licenses-list",
    sectionId: "licenses",
    label: "List licenses",
    description: "List generated license codes.",
    method: "GET",
    fields: [],
    buildPath: () => "licenses",
  },
  {
    id: "licenses-get",
    sectionId: "licenses",
    label: "Get license",
    description: "Inspect a license code.",
    method: "GET",
    fields: [textField("code", "License code")],
    buildPath: (values) => `licenses/${values.code as string}`,
  },
  {
    id: "licenses-create",
    sectionId: "licenses",
    label: "Create license",
    description: "Generate a new license code with limits and duration.",
    method: "POST",
    fields: [
      textField("duration", "Duration", {
        placeholder: "7d",
      }),
      numberField("maxUses", "Max uses", {
        minimum: 1,
        defaultValue: 1,
      }),
      numberField("maxBots", "Max bots", {
        minimum: 1,
        defaultValue: 1,
      }),
      optionalTextField("note", "Note"),
      datetimeField("expiresAt", "Expires at", {
        required: false,
      }),
    ],
    buildPath: () => "licenses",
    buildBody: (values) => ({
      duration: values.duration,
      maxUses: values.maxUses,
      maxBots: values.maxBots,
      note: values.note,
      expiresAt: values.expiresAt,
    }),
  },
  {
    id: "licenses-usage",
    sectionId: "licenses",
    label: "License usage",
    description: "Read usage history for a license code.",
    method: "GET",
    fields: [
      textField("code", "License code"),
      numberField("limit", "Limit", {
        minimum: 1,
        required: false,
        defaultValue: 25,
      }),
    ],
    buildPath: (values) => `licenses/${values.code as string}/usage`,
    buildQuery: (values) => ({
      limit: values.limit as number | undefined,
    }),
  },
  {
    id: "licenses-disable",
    sectionId: "licenses",
    label: "Disable license",
    description: "Disable a license code without deleting it.",
    method: "POST",
    tone: "destructive",
    fields: [textField("code", "License code")],
    buildPath: (values) => `licenses/${values.code as string}/disable`,
  },
  {
    id: "licenses-delete",
    sectionId: "licenses",
    label: "Delete license",
    description: "Delete a license code permanently.",
    method: "DELETE",
    tone: "destructive",
    fields: [textField("code", "License code")],
    buildPath: (values) => `licenses/${values.code as string}`,
  },
  {
    id: "system-stats",
    sectionId: "system",
    label: "System stats",
    description: "Read high-level runtime counts and health.",
    method: "GET",
    fields: [],
    buildPath: () => "system/stats",
  },
  {
    id: "system-validation",
    sectionId: "system",
    label: "Validation report",
    description: "Read the runtime validation report.",
    method: "GET",
    fields: [],
    buildPath: () => "system/validation",
  },
  {
    id: "system-audit",
    sectionId: "system",
    label: "Audit trail",
    description: "Read audit entries with optional limit and category filters.",
    method: "GET",
    fields: [
      numberField("limit", "Limit", {
        minimum: 1,
        required: false,
        defaultValue: 10,
      }),
      optionalTextField("category", "Category"),
    ],
    buildPath: () => "system/audit",
    buildQuery: (values) => ({
      limit: values.limit as number | undefined,
      category: values.category as string | undefined,
    }),
  },
  {
    id: "system-notifications",
    sectionId: "system",
    label: "Notifications",
    description: "Read notifications with optional type filtering.",
    method: "GET",
    fields: [
      numberField("limit", "Limit", {
        minimum: 1,
        required: false,
        defaultValue: 10,
      }),
      optionalTextField("type", "Type"),
    ],
    buildPath: () => "system/notifications",
    buildQuery: (values) => ({
      limit: values.limit as number | undefined,
      type: values.type as string | undefined,
    }),
  },
  {
    id: "system-clear-notifications",
    sectionId: "system",
    label: "Clear notifications",
    description: "Clear all notifications or only a specific type.",
    method: "DELETE",
    tone: "destructive",
    fields: [
      optionalTextField("type", "Type", {
        placeholder: "Leave blank to clear all",
      }),
    ],
    buildPath: () => "system/notifications",
    buildBody: (values) => ({
      type: values.type ?? null,
    }),
  },
  {
    id: "system-reset",
    sectionId: "system",
    label: "Reset scope",
    description: "Execute a controlled reset against one system scope.",
    method: "POST",
    tone: "destructive",
    fields: [
      selectField("scope", "Scope", SYSTEM_RESET_OPTIONS, {
        defaultValue: "notifications",
      }),
    ],
    buildPath: () => "system/reset",
    buildBody: (values) => ({
      scope: values.scope,
    }),
  },
];

export function getOperationsForSection(sectionId: SectionId) {
  return API_OPERATIONS.filter((operation) => operation.sectionId === sectionId);
}

export function createInitialFormState(operation: OperationDefinition) {
  return Object.fromEntries(
    operation.fields.map((field) => [
      field.name,
      Array.isArray(field.defaultValue)
        ? field.defaultValue
        : field.defaultValue === undefined
          ? ""
          : String(field.defaultValue),
    ]),
  ) as OperationFormState;
}

export function resolveOperationRequest(
  operation: OperationDefinition,
  formState: OperationFormState,
) {
  const parsedValues = Object.fromEntries(
    operation.fields.map((field) => {
      const rawValue =
        formState[field.name] ??
        (field.kind === "multi-select" ? [] : "");
      const parsedValue = field.parse
        ? field.parse(rawValue)
        : Array.isArray(rawValue)
          ? rawValue
          : rawValue;
      return [field.name, parsedValue];
    }),
  ) as ParsedValues;

  return {
    path: operation.buildPath(parsedValues),
    query: operation.buildQuery?.(parsedValues),
    body: operation.buildBody?.(parsedValues),
  };
}
