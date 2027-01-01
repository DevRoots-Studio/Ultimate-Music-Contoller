import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Inject,
  Injectable,
  SetMetadata,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { forbidden } from "@umc/core/utils/errors.js";
import type { Request } from "express";
import { ServiceAccounts } from "../auth/ServiceAccounts.js";
import { Sessions } from "../auth/Sessions.js";
import type { Level, Scope } from "../contract.js";
import { CORE, type Core } from "../tokens.js";
import { Unauthorized } from "./errors.js";

/** Who asks: a person with a browser, or a program with a key. */
export type Actor =
  | {
      type: "user";
      id: string;
      by: string;
      name: string;
      avatarUrl: string | null;
      sessionId: string;
    }
  | { type: "service"; id: string; by: string; name: string; scopes: Scope[] };

export type ApiRequest = Request & { actor?: Actor; rawBody?: Buffer };

/**
 * - `public`: nobody has to sign in.
 * - `person`: any signed-in person, about themselves. Programs are refused.
 * - `admin`, `owner`: of the subscription or the bot in the address.
 * - `system`: system owners.
 */
export type Access = "public" | "person" | Level;

const ACCESS = "access";
const SCOPE = "scope";

/** Says who may use a route. A route without it is refused. */
export const Allow = (access: Access) => SetMetadata(ACCESS, access);
/** The area a program needs for changes here. Looking needs `read`. */
export const Area = (scope: Scope) => SetMetadata(SCOPE, scope);

export const CurrentActor = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  const { actor } = context.switchToHttp().getRequest<ApiRequest>();
  if (!actor) throw new Unauthorized("Sign in first.");
  return actor;
});

const SAFE = new Set(["GET", "HEAD"]);

/**
 * The only place that decides about access. It asks the same service of the core as the Discord
 * controller, so both have the same rules.
 */
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(CORE) private readonly core: Core,
    @Inject(Sessions) private readonly sessions: Sessions,
    @Inject(ServiceAccounts) private readonly services: ServiceAccounts,
  ) {}

  canActivate(context: ExecutionContext) {
    const places = [context.getHandler(), context.getClass()];
    const access = this.reflector.getAllAndOverride<Access | undefined>(ACCESS, places);
    if (!access) throw forbidden("This route doesn't say who may use it.");
    if (access === "public") return true;

    const request = context.switchToHttp().getRequest<ApiRequest>();
    const actor = this.identify(request);
    request.actor = actor;
    if (actor.type === "service") {
      const area = this.reflector.getAllAndOverride<Scope | undefined>(SCOPE, places);
      const needed = SAFE.has(request.method) ? "read" : area;
      if (access === "person" || !needed) throw forbidden("Programs can't use this.");
      if (!actor.scopes.includes(needed)) throw forbidden(`This key lacks the scope "${needed}".`);
      return true;
    }
    this.checkPerson(actor.id, access, request);
    return true;
  }

  private identify(request: ApiRequest): Actor {
    if (request.headers["x-service-client-id"]) return this.services.authenticate(request);
    // Another site can make a browser send the cookie, but not this header.
    if (!SAFE.has(request.method) && request.headers["x-requested-with"] !== "umc") {
      throw forbidden("The header X-Requested-With: umc is missing.");
    }
    return this.sessions.authenticate(request);
  }

  private checkPerson(userId: string, access: Exclude<Access, "public">, request: Request) {
    if (access === "person") return;
    if (access === "system") {
      this.core.access.requireSystem(userId);
      return;
    }
    const { subscriptionId, botId } = request.params as Record<string, string>;
    if (!subscriptionId && !botId) throw forbidden("This route has no subscription.");
    this.core.access.require(userId, access, subscriptionId ? { subscriptionId } : { botId });
  }
}
