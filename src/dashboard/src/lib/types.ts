export type AuthMode = "user" | "service";

export type ApiUserRecord = {
  discordUserId: string;
  username: string;
  globalName: string | null;
  avatarUrl: string | null;
  role: "owner" | "admin" | "viewer";
  status: string;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type UserSession = {
  tokenType: "Bearer";
  accessToken: string;
  expiresIn: string;
  refreshToken: string;
  user: ApiUserRecord;
  receivedAt: string;
};

export type ServiceSession = {
  clientId: string;
  secret: string;
  connectedAt: string;
  lastProbeStatus: number | null;
  lastProbeAt: string | null;
};

export type DashboardState = {
  apiBaseUrl: string;
  activeAuthMode: AuthMode;
  userSession: UserSession | null;
  serviceSession: ServiceSession | null;
};

export type ApiResponseSnapshot = {
  ok: boolean;
  status: number;
  statusText: string;
  headers: Record<string, string>;
  receivedAt: string;
  data: unknown;
  error: string | null;
  request: {
    method: string;
    path: string;
    url: string;
    authMode: AuthMode | "none";
    body?: unknown;
    query?: Record<string, string | number | boolean | null | undefined>;
  };
};

export type OperationFormState = Record<string, string | string[]>;

export type SectionId =
  | "overview"
  | "auth"
  | "users"
  | "service-accounts"
  | "settings"
  | "tokens"
  | "subscriptions"
  | "bots"
  | "profiles"
  | "licenses"
  | "system";
