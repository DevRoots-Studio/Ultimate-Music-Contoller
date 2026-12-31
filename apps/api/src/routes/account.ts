import { Controller, Delete, Get, HttpCode, Inject, Param, Post, Req, Res } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import type { Request, Response } from "express";
import { DiscordLogin } from "../auth/DiscordLogin.js";
import { Sessions } from "../auth/Sessions.js";
import type { Me, Session } from "../contract.js";
import { type Actor, Allow, CurrentActor } from "../http/access.js";
import { publicMessage } from "@umc/core/utils/errors.js";
import logger from "@umc/core/utils/logger.js";
import { CONFIG, CORE, type ApiConfig, type Core } from "../tokens.js";

@Controller()
export class AccountController {
  constructor(
    @Inject(CORE) private readonly core: Core,
    @Inject(CONFIG) private readonly config: ApiConfig,
    @Inject(Sessions) private readonly sessions: Sessions,
    @Inject(DiscordLogin) private readonly login: DiscordLogin,
  ) {}

  @Allow("public")
  @Get("health")
  health() {
    return { ok: true };
  }

  @Allow("public")
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Get("auth/login")
  begin(@Req() request: Request, @Res() response: Response) {
    this.redirect(response, () => this.login.begin(request, response));
  }

  @Allow("public")
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Get("auth/callback")
  async finish(@Req() request: Request, @Res() response: Response) {
    await this.redirect(response, async () => {
      const { profile, page } = await this.login.finish(request, response);
      this.sessions.start(profile, request, response);
      return `${this.config.dashboardUrl}${page}`;
    });
  }

  @Allow("public")
  @HttpCode(204)
  @Post("auth/logout")
  logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    this.sessions.end(request, response);
  }

  @Allow("person")
  @Get("me")
  me(@CurrentActor() actor: Actor): Me {
    const { id, name } = actor;
    const avatarUrl = actor.type === "user" ? actor.avatarUrl : null;
    return { id, name, avatarUrl, isSystemOwner: this.core.access.isSystemOwner(id) };
  }

  @Allow("person")
  @Get("me/sessions")
  list(@CurrentActor() actor: Actor): Session[] {
    return actor.type === "user" ? this.sessions.list(actor.id, actor.sessionId) : [];
  }

  @Allow("person")
  @HttpCode(204)
  @Delete("me/sessions/:id")
  end(@CurrentActor() actor: Actor, @Param("id") id: string) {
    this.sessions.endOne(actor.id, id);
  }

  /** A browser that goes from page to page can't show JSON, so errors go to the sign-in page. */
  private async redirect(response: Response, target: () => string | Promise<string>) {
    let url: string;
    try {
      url = await target();
    } catch (error) {
      const message = publicMessage(error, "The sign-in didn't work. Try again.");
      if (!(error instanceof Error) || error.name !== "DomainError") {
        logger.error("A sign-in failed", "API", error);
      }
      url = `${this.config.dashboardUrl}/login?${new URLSearchParams({ error: message })}`;
    }
    response.redirect(303, url);
  }
}
