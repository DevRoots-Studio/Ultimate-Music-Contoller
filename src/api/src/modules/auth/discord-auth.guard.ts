import { ExecutionContext, Injectable } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import type { Request } from "express";
import {
  encodeBrowserAuthState,
  resolveBrowserAuthReturnTo,
} from "./browser-auth.js";

@Injectable()
export class DiscordAuthGuard extends AuthGuard("discord") {
  getAuthenticateOptions(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request>();
    const returnTo = resolveBrowserAuthReturnTo(request);
    if (!returnTo) {
      return undefined;
    }

    return {
      state: encodeBrowserAuthState(returnTo),
    };
  }
}
