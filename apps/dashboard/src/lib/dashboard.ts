import type { LucideIcon } from "lucide-react";
import {
  Activity,
  Bot,
  Fingerprint,
  KeyRound,
  LayoutGrid,
  ScrollText,
  ServerCog,
  Settings2,
  Shield,
  Ticket,
  Users,
} from "lucide-react";
import type { SectionId } from "./types";

export type SectionDefinition = {
  id: SectionId;
  label: string;
  eyebrow: string;
  summary: string;
  icon: LucideIcon;
  routeCount: number;
  routePreview: string[];
};

export const SECTION_DEFINITIONS: SectionDefinition[] = [
  {
    id: "overview",
    label: "Control Deck",
    eyebrow: "Status",
    summary: "Live identity, health, and response telemetry for the API session you are driving.",
    icon: LayoutGrid,
    routeCount: 0,
    routePreview: [],
  },
  {
    id: "auth",
    label: "Authentication",
    eyebrow: "Entry",
    summary: "Discord OAuth for people and HMAC-signed service headers for machine clients.",
    icon: Shield,
    routeCount: 5,
    routePreview: [
      "GET /auth/discord",
      "GET /auth/discord/callback",
      "POST /auth/refresh",
      "GET /auth/me",
      "POST /auth/logout",
    ],
  },
  {
    id: "users",
    label: "Users",
    eyebrow: "Owners",
    summary: "Inspect registered Discord accounts and elevate or reduce their global role.",
    icon: Users,
    routeCount: 3,
    routePreview: [
      "GET /users",
      "GET /users/:discordUserId",
      "PATCH /users/:discordUserId/role",
    ],
  },
  {
    id: "service-accounts",
    label: "Service Accounts",
    eyebrow: "HMAC",
    summary: "Issue machine identities, rotate secrets, and shape permission scopes.",
    icon: ServerCog,
    routeCount: 6,
    routePreview: [
      "GET /service-accounts",
      "GET /service-accounts/:id",
      "POST /service-accounts",
      "PATCH /service-accounts/:id",
      "POST /service-accounts/:id/rotate-secret",
      "DELETE /service-accounts/:id",
    ],
  },
  {
    id: "settings",
    label: "Settings",
    eyebrow: "Config",
    summary: "Read, replace, and delete arbitrary system settings values.",
    icon: Settings2,
    routeCount: 4,
    routePreview: [
      "GET /settings",
      "GET /settings/:key",
      "PUT /settings/:key",
      "DELETE /settings/:key",
    ],
  },
  {
    id: "tokens",
    label: "Tokens",
    eyebrow: "Stock",
    summary: "Manage token inventory, secret rotation, lifecycle state, and token swaps.",
    icon: KeyRound,
    routeCount: 11,
    routePreview: [
      "GET /tokens",
      "GET /tokens/pool-health",
      "GET /tokens/:tokenSelector",
      "POST /tokens",
      "PATCH /tokens/:tokenSelector/secret",
      "POST /tokens/:tokenSelector/rotate",
      "PATCH /tokens/:tokenSelector/state",
      "DELETE /tokens/:tokenSelector",
      "POST /tokens/:tokenSelector/revoke",
      "POST /tokens/:tokenSelector/reassign",
      "POST /tokens/swap",
    ],
  },
  {
    id: "subscriptions",
    label: "Subscriptions",
    eyebrow: "Commercial",
    summary: "Provision guild subscriptions, extend terms, freeze, restore, and assign admins.",
    icon: Fingerprint,
    routeCount: 13,
    routePreview: [
      "GET /subscriptions",
      "GET /subscriptions/:subscriptionId",
      "POST /subscriptions",
      "PATCH /subscriptions/:subscriptionId",
      "DELETE /subscriptions/:subscriptionId",
      "POST /subscriptions/:subscriptionId/extend",
      "POST /subscriptions/:subscriptionId/reduce",
      "POST /subscriptions/:subscriptionId/freeze",
      "POST /subscriptions/:subscriptionId/unfreeze",
      "POST /subscriptions/:subscriptionId/cancel",
      "POST /subscriptions/:subscriptionId/restore",
      "POST /subscriptions/:subscriptionId/admins",
      "DELETE /subscriptions/:subscriptionId/admins/:userId",
    ],
  },
  {
    id: "bots",
    label: "Bots",
    eyebrow: "Fleet",
    summary: "Launch, stop, replace, move, and destroy the running bot fleet.",
    icon: Bot,
    routeCount: 11,
    routePreview: [
      "GET /bots",
      "GET /bots/:botId",
      "POST /bots",
      "DELETE /bots/:botId",
      "POST /bots/:botId/start",
      "POST /bots/:botId/stop",
      "POST /bots/:botId/restart",
      "POST /bots/:botId/force-stop",
      "POST /bots/:botId/move",
      "POST /bots/:botId/replace-identity",
      "POST /bots/swap-identities",
    ],
  },
  {
    id: "profiles",
    label: "Profiles",
    eyebrow: "Identity",
    summary: "Inspect bot presentation fields and patch or clear the profile payload.",
    icon: Activity,
    routeCount: 3,
    routePreview: [
      "GET /profiles/:botId",
      "PATCH /profiles/:botId",
      "POST /profiles/:botId/clear",
    ],
  },
  {
    id: "licenses",
    label: "Licenses",
    eyebrow: "Codes",
    summary: "Generate time-bound codes, inspect usage, and revoke old entitlements.",
    icon: Ticket,
    routeCount: 6,
    routePreview: [
      "GET /licenses",
      "GET /licenses/:code",
      "POST /licenses",
      "GET /licenses/:code/usage",
      "POST /licenses/:code/disable",
      "DELETE /licenses/:code",
    ],
  },
  {
    id: "system",
    label: "System",
    eyebrow: "Ops",
    summary: "Audit trails, validation, notifications, resets, and runtime health reads.",
    icon: ScrollText,
    routeCount: 6,
    routePreview: [
      "GET /system/stats",
      "GET /system/validation",
      "GET /system/audit",
      "GET /system/notifications",
      "DELETE /system/notifications",
      "POST /system/reset",
    ],
  },
];

export function getSectionDefinition(id: SectionId) {
  return (
    SECTION_DEFINITIONS.find((section) => section.id === id) ??
    SECTION_DEFINITIONS[0]
  );
}
