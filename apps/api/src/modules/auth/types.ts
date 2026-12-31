import type { Permission, SystemRole } from "../../common/guards/access-control.service.js";

export type DiscordProfile = {
  id: string;
  username: string;
  globalName: string | null;
  avatarUrl: string | null;
};

export type ApiUserRecord = {
  discordUserId: string;
  username: string;
  globalName: string | null;
  avatarUrl: string | null;
  role: SystemRole;
  status: string;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type RefreshTokenRecord = {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
  revokedAt: string | null;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: string;
};

export type ServiceAccountRecord = {
  id: string;
  name: string;
  role: SystemRole;
  status: string;
  permissions: Permission[];
  createdByUserId: string | null;
  lastUsedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ServiceAccountSecretRecord = ServiceAccountRecord & {
  secretCiphertext: Buffer;
  secretIv: Buffer;
  secretAuthTag: Buffer;
  keyVersion: number;
  secretFingerprint: string;
};
