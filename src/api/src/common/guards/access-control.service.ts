import {
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { ApiRuntimeService } from "../../runtime/api-runtime.service.js";
import { ApiAuthService } from "../../modules/auth/api-auth.service.js";

export const PERMISSIONS = {
  SYSTEM_SUBSCRIPTION_MANAGE: "system.subscription.manage",
  SYSTEM_TOKEN_MANAGE: "system.token.manage",
  SYSTEM_BOT_MANAGE: "system.bot.manage",
  SYSTEM_PROFILE_MANAGE: "system.profile.manage",
  SYSTEM_LICENSE_MANAGE: "system.license.manage",
  SYSTEM_AUDIT_READ: "system.audit.read",
  SYSTEM_NOTIFICATIONS_MANAGE: "system.notifications.manage",
  SYSTEM_RESET_EXECUTE: "system.reset.execute",
  SYSTEM_SETTINGS_MANAGE: "system.settings.manage",
  SUBSCRIPTION_MANAGE: "subscription.manage",
  SUBSCRIPTION_PROFILE_MANAGE: "subscription.profile.manage",
  SUBSCRIPTION_BOT_OPERATE: "subscription.bot.operate",
  USER_MANAGE: "system.user.manage",
  SERVICE_ACCOUNT_MANAGE: "system.service.manage",
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];
export type SystemRole = "owner" | "admin" | "viewer";

export type UserActor = {
  type: "user";
  id: string;
  role: SystemRole;
  permissions: Permission[];
  user: {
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
};

export type ServiceActor = {
  type: "service";
  id: string;
  role: SystemRole;
  permissions: Permission[];
  serviceAccount: {
    id: string;
    name: string;
    role: SystemRole;
    permissions: Permission[];
    status: string;
    createdByUserId: string | null;
    lastUsedAt: string | null;
    createdAt: string;
    updatedAt: string;
  };
};

export type ApiActor = UserActor | ServiceActor;

const OWNER_PERMISSIONS = Object.values(PERMISSIONS);
const ADMIN_PERMISSIONS: Permission[] = [
  PERMISSIONS.SYSTEM_SUBSCRIPTION_MANAGE,
  PERMISSIONS.SYSTEM_TOKEN_MANAGE,
  PERMISSIONS.SYSTEM_BOT_MANAGE,
  PERMISSIONS.SYSTEM_PROFILE_MANAGE,
  PERMISSIONS.SYSTEM_LICENSE_MANAGE,
  PERMISSIONS.SYSTEM_AUDIT_READ,
  PERMISSIONS.SYSTEM_NOTIFICATIONS_MANAGE,
  PERMISSIONS.SYSTEM_SETTINGS_MANAGE,
];
const VIEWER_PERMISSIONS: Permission[] = [PERMISSIONS.SYSTEM_AUDIT_READ];

@Injectable()
export class AccessControlService {
  constructor(
    @Inject(ApiRuntimeService)
    private readonly runtime: ApiRuntimeService,
    @Inject(ApiAuthService)
    private readonly authService: ApiAuthService,
  ) {}

  ensureAuthenticated(actor?: ApiActor): ApiActor {
    if (!actor) {
      throw new UnauthorizedException("Authentication required.");
    }

    return actor;
  }

  assertOwner(actor?: ApiActor) {
    const resolved = this.ensureAuthenticated(actor);
    if (resolved.role !== "owner") {
      throw new ForbiddenException("Owner access is required.");
    }
  }

  assertSystemPermission(actor: ApiActor | undefined, permission: Permission) {
    const resolved = this.ensureAuthenticated(actor);
    if (!this.hasSystemPermission(resolved, permission)) {
      throw new ForbiddenException(
        `Missing required permission: ${permission}`,
      );
    }
  }

  async assertSubscriptionAccess(
    actor: ApiActor | undefined,
    options: {
      subscriptionId?: string | null;
      botId?: string | null;
      systemPermission: Permission;
      subscriptionPermission?: Permission;
      requireOwner?: boolean;
    },
  ) {
    const resolved = this.ensureAuthenticated(actor);
    if (this.hasSystemPermission(resolved, options.systemPermission)) {
      return;
    }

    if (resolved.type !== "user") {
      throw new ForbiddenException(
        `Missing required permission: ${options.systemPermission}`,
      );
    }

    const context =
      await this.runtime
        .getContext()
        .authorizationService.resolveActorContext({
        userId: resolved.user.discordUserId,
        subscriptionId: options.subscriptionId || null,
        botId: options.botId || null,
      } as any);

    if (!context.subscription) {
      throw new ForbiddenException("Subscription access was denied.");
    }

    if (options.requireOwner) {
      if (!context.isSystemOwner && context.subscriptionRole !== "owner") {
        throw new ForbiddenException("Subscription owner access is required.");
      }
      return;
    }

    const requiredPermission =
      options.subscriptionPermission || PERMISSIONS.SUBSCRIPTION_MANAGE;
    const hasPermission =
      context.capabilitySet instanceof Set &&
      context.capabilitySet.has(requiredPermission);
    if (!hasPermission) {
      throw new ForbiddenException(
        `Missing required permission: ${requiredPermission}`,
      );
    }
  }

  hasSystemPermission(actor: ApiActor, permission: Permission) {
    const effectivePermissions = new Set<Permission>([
      ...this.permissionsForRole(actor.role),
      ...actor.permissions,
    ]);

    return effectivePermissions.has(permission);
  }

  permissionsForRole(role: SystemRole): Permission[] {
    switch (role) {
      case "owner":
        return OWNER_PERMISSIONS;
      case "admin":
        return ADMIN_PERMISSIONS;
      default:
        return VIEWER_PERMISSIONS;
    }
  }

  normalizeRole(role: string | null | undefined): SystemRole {
    const normalized = String(role || "")
      .trim()
      .toLowerCase();
    if (normalized === "owner" || normalized === "admin") {
      return normalized;
    }

    return "viewer";
  }

  toUserActor(user: Awaited<ReturnType<ApiAuthService["findUserById"]>>): UserActor {
    if (!user) {
      throw new UnauthorizedException("User account not found.");
    }

    const role = this.authService.resolveEffectiveUserRole(user.discordUserId, user.role);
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
  }

  toServiceActor(
    serviceAccount: Awaited<
      ReturnType<ApiAuthService["findServiceAccountById"]>
    >,
  ): ServiceActor {
    if (!serviceAccount) {
      throw new UnauthorizedException("Service account not found.");
    }

    const role = this.normalizeRole(serviceAccount.role);
    return {
      type: "service",
      id: serviceAccount.id,
      role,
      permissions: serviceAccount.permissions,
      serviceAccount: {
        ...serviceAccount,
        role,
      },
    };
  }
}
