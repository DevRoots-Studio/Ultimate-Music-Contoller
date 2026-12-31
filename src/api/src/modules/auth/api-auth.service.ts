import {
  Inject,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import type { Request } from "express";
import type { ApiActor, Permission, SystemRole } from "../../common/guards/access-control.service.js";
import type {
  ApiUserRecord,
  DiscordProfile,
  ServiceAccountRecord,
} from "./types.js";
import { ApiUserRepository } from "./api-user.repository.js";
import { RefreshTokenRepository } from "./refresh-token.repository.js";
import { ServiceAccountRepository } from "./service-account.repository.js";
import { RequestNonceRepository } from "./request-nonce.repository.js";
import { ApiCryptoService } from "./api-crypto.service.js";

const ACCESS_TOKEN_TTL = process.env.API_JWT_ACCESS_TTL || "15m";
const REFRESH_TOKEN_TTL_MS = Number(
  process.env.API_JWT_REFRESH_TTL_MS || 1000 * 60 * 60 * 24 * 30,
);
const SERVICE_CLOCK_SKEW_MS = Number(
  process.env.API_SERVICE_CLOCK_SKEW_MS || 1000 * 60 * 5,
);

function nowIso() {
  return new Date().toISOString();
}

function buildClientSignaturePayload(request: Request, timestamp: string, nonce: string) {
  const rawBody = (request as Request & { rawBody?: Buffer }).rawBody;
  const bodyBuffer =
    rawBody !== undefined
      ? Buffer.from(rawBody)
      : request.body == null
        ? Buffer.alloc(0)
        : Buffer.from(JSON.stringify(request.body));
  const bodyHash = Buffer.from(bodyBuffer).length
    ? Buffer.from(bodyBuffer).toString("base64url")
    : "";

  return [
    timestamp,
    nonce,
    request.method.toUpperCase(),
    request.originalUrl || request.url || "/",
    bodyHash,
  ].join(".");
}

@Injectable()
export class ApiAuthService {
  private readonly users = new ApiUserRepository();
  private readonly refreshTokens = new RefreshTokenRepository();
  private readonly serviceAccounts = new ServiceAccountRepository();
  private readonly requestNonces = new RequestNonceRepository();

  constructor(
    @Inject(JwtService)
    private readonly jwtService: JwtService,
    @Inject(ApiCryptoService)
    private readonly cryptoService: ApiCryptoService,
  ) {}

  resolveEffectiveUserRole(
    discordUserId: string,
    storedRole: string | null | undefined,
  ): SystemRole {
    const envOwners = new Set(
      (process.env.API_OWNER_IDS || process.env.OWNER_IDS || "")
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean),
    );
    if (envOwners.has(discordUserId)) {
      return "owner";
    }

    const normalized = String(storedRole || "viewer").trim().toLowerCase();
    if (normalized === "owner" || normalized === "admin") {
      return normalized;
    }

    return "viewer";
  }

  findUserById(discordUserId: string) {
    return this.users.findById(discordUserId);
  }

  listUsers() {
    return this.users.listAll();
  }

  updateUserRole(discordUserId: string, role: SystemRole) {
    return this.users.updateRole(discordUserId, role);
  }

  findServiceAccountById(id: string) {
    return this.serviceAccounts.findById(id);
  }

  listServiceAccounts() {
    return this.serviceAccounts.listAll();
  }

  createServiceAccount(options: {
    id: string;
    name: string;
    role: SystemRole;
    permissions: Permission[];
    createdByUserId: string | null;
  }) {
    const secret = this.cryptoService.createRandomToken(32);
    const payload = this.cryptoService.buildServiceSecretPayload(secret);
    const account = this.serviceAccounts.create({
      id: options.id,
      name: options.name,
      role: options.role,
      status: "active",
      permissions: options.permissions,
      createdByUserId: options.createdByUserId,
      payload,
    });

    return {
      account,
      secret,
    };
  }

  updateServiceAccount(options: {
    id: string;
    name: string;
    role: SystemRole;
    status: string;
    permissions: Permission[];
  }) {
    return this.serviceAccounts.update(options);
  }

  rotateServiceAccountSecret(id: string) {
    const existing = this.serviceAccounts.findById(id);
    if (!existing) {
      throw new UnauthorizedException("Service account not found.");
    }

    const secret = this.cryptoService.createRandomToken(32);
    const payload = this.cryptoService.buildServiceSecretPayload(secret);
    const account = this.serviceAccounts.rotateSecret({ id, payload });
    return { account, secret };
  }

  deleteServiceAccount(id: string) {
    return this.serviceAccounts.delete(id);
  }

  async createSession(
    profile: DiscordProfile,
    request: Request,
  ): Promise<{
    tokenType: "Bearer";
    accessToken: string;
    expiresIn: string;
    refreshToken: string;
    user: ApiUserRecord;
  }> {
    const existing = this.users.findById(profile.id);
    const role = this.resolveEffectiveUserRole(profile.id, existing?.role);
    const user = this.users.upsert({
      discordUserId: profile.id,
      username: profile.username,
      globalName: profile.globalName,
      avatarUrl: profile.avatarUrl,
      role,
      status: "active",
      lastLoginAt: nowIso(),
    });

    if (!user) {
      throw new UnauthorizedException("Failed to create user session.");
    }

    this.refreshTokens.deleteExpired();
    const refreshToken = this.cryptoService.createRandomToken();
    const refreshTokenHash = this.cryptoService.hashValue(refreshToken);
    const refreshTokenId = this.cryptoService.createUuid();
    const refreshExpiresAt = new Date(
      Date.now() + REFRESH_TOKEN_TTL_MS,
    ).toISOString();
    this.refreshTokens.create({
      id: refreshTokenId,
      userId: user.discordUserId,
      tokenHash: refreshTokenHash,
      expiresAt: refreshExpiresAt,
      userAgent:
        typeof request.headers["user-agent"] === "string"
          ? request.headers["user-agent"]
          : null,
      ipAddress:
        typeof request.ip === "string" && request.ip.trim() !== ""
          ? request.ip
          : null,
    });

    const accessToken = await this.jwtService.signAsync(
      {
        sub: user.discordUserId,
        typ: "access",
      },
      {
        expiresIn: ACCESS_TOKEN_TTL as any,
        secret: this.getJwtSecret(),
      },
    );

    return {
      tokenType: "Bearer",
      accessToken,
      expiresIn: ACCESS_TOKEN_TTL,
      refreshToken,
      user,
    };
  }

  async refreshSession(refreshToken: string, request: Request) {
    const refreshHash = this.cryptoService.hashValue(refreshToken);
    const tokenRow = this.refreshTokens.findByHash(refreshHash);
    if (!tokenRow || tokenRow.revokedAt) {
      throw new UnauthorizedException("Refresh token is invalid.");
    }

    if (new Date(tokenRow.expiresAt).getTime() <= Date.now()) {
      this.refreshTokens.revokeByHash(refreshHash);
      throw new UnauthorizedException("Refresh token has expired.");
    }

    const user = this.users.findById(tokenRow.userId);
    if (!user || user.status !== "active") {
      throw new UnauthorizedException("User account is not active.");
    }

    this.refreshTokens.revokeByHash(refreshHash);
    return this.createSession(
      {
        id: user.discordUserId,
        username: user.username,
        globalName: user.globalName,
        avatarUrl: user.avatarUrl,
      },
      request,
    );
  }

  logout(refreshToken: string) {
    const refreshHash = this.cryptoService.hashValue(refreshToken);
    this.refreshTokens.revokeByHash(refreshHash);
    return { success: true };
  }

  async authenticateRequest(request: Request): Promise<ApiActor> {
    const bearerHeader = request.headers.authorization;
    if (typeof bearerHeader === "string" && bearerHeader.startsWith("Bearer ")) {
      const token = bearerHeader.slice("Bearer ".length).trim();
      return this.authenticateAccessToken(token);
    }

    return this.authenticateServiceRequest(request);
  }

  async authenticateAccessToken(accessToken: string): Promise<ApiActor> {
    try {
      const payload = await this.jwtService.verifyAsync<{
        sub: string;
        typ: string;
      }>(accessToken, {
        secret: this.getJwtSecret(),
      });

      if (payload.typ !== "access") {
        throw new UnauthorizedException("Invalid access token.");
      }

      const user = this.users.findById(payload.sub);
      if (!user || user.status !== "active") {
        throw new UnauthorizedException("User account is not active.");
      }

      const role = this.resolveEffectiveUserRole(user.discordUserId, user.role);
      return {
        type: "user",
        id: user.discordUserId,
        role,
        permissions: [],
        user: {
          ...user,
          role,
        },
      };
    } catch (error) {
      throw new UnauthorizedException("Access token is invalid.");
    }
  }

  async authenticateServiceRequest(request: Request): Promise<ApiActor> {
    const clientId = String(request.headers["x-service-client-id"] || "").trim();
    const timestamp = String(request.headers["x-service-timestamp"] || "").trim();
    const nonce = String(request.headers["x-service-nonce"] || "").trim();
    const signature = String(request.headers["x-service-signature"] || "").trim();

    if (!clientId || !timestamp || !nonce || !signature) {
      throw new UnauthorizedException("Service authentication headers are missing.");
    }

    const timestampMs = Number(timestamp);
    if (!Number.isFinite(timestampMs)) {
      throw new UnauthorizedException("Service request timestamp is invalid.");
    }

    if (Math.abs(Date.now() - timestampMs) > SERVICE_CLOCK_SKEW_MS) {
      throw new UnauthorizedException("Service request timestamp is outside the allowed clock skew.");
    }

    this.requestNonces.deleteExpired();
    if (this.requestNonces.findByNonce(nonce)) {
      throw new UnauthorizedException("Service request nonce has already been used.");
    }

    const account = this.serviceAccounts.findByIdWithSecret(clientId);
    if (!account || account.status !== "active") {
      throw new UnauthorizedException("Service account is not active.");
    }

    const secret = this.cryptoService.decryptServiceSecret(account);
    const expectedSignature = this.cryptoService.createHmac(
      secret,
      buildClientSignaturePayload(request, timestamp, nonce),
    );

    if (!this.cryptoService.timingSafeHexEqual(expectedSignature, signature)) {
      throw new UnauthorizedException("Service request signature is invalid.");
    }

    this.requestNonces.create({
      nonce,
      clientId,
      expiresAt: new Date(Date.now() + SERVICE_CLOCK_SKEW_MS).toISOString(),
    });
    this.serviceAccounts.markUsed(clientId);

    return {
      type: "service",
      id: account.id,
      role: account.role,
      permissions: account.permissions,
      serviceAccount: {
        id: account.id,
        name: account.name,
        role: account.role,
        permissions: account.permissions,
        status: account.status,
        createdByUserId: account.createdByUserId,
        lastUsedAt: account.lastUsedAt,
        createdAt: account.createdAt,
        updatedAt: account.updatedAt,
      },
    };
  }

  private getJwtSecret() {
    const secret = process.env.API_JWT_SECRET || process.env.JWT_SECRET;
    if (!secret) {
      throw new Error("API_JWT_SECRET is required for API authentication.");
    }

    return secret;
  }
}
