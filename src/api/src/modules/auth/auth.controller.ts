import {
  Body,
  Controller,
  Get,
  Inject,
  Post,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { Public } from "../../common/decorators/public.decorator.js";
import { CurrentActor } from "../../common/decorators/current-actor.decorator.js";
import { ZodValidationPipe } from "../../common/validation/zod-validation.pipe.js";
import { ApiAuthService } from "./api-auth.service.js";
import { z } from "zod";
import { DiscordAuthGuard } from "./discord-auth.guard.js";
import {
  renderBrowserAuthCompletionPage,
  resolveBrowserAuthReturnTo,
} from "./browser-auth.js";

const refreshSchema = z.object({
  refreshToken: z.string().min(1),
});

@Controller("auth")
export class AuthController {
  constructor(
    @Inject(ApiAuthService)
    private readonly authService: ApiAuthService,
  ) {}

  @Public()
  @Get("discord")
  @UseGuards(DiscordAuthGuard)
  async discordLogin(
    @Req() request: Request & { user: any },
    @Res({ passthrough: true }) response: Response,
  ) {
    const session = await this.authService.createSession(request.user, request);
    return this.respondWithSession(request, response, session);
  }

  @Public()
  @Get("discord/callback")
  @UseGuards(DiscordAuthGuard)
  async discordCallback(
    @Req() request: Request & { user: any },
    @Res({ passthrough: true }) response: Response,
  ) {
    const session = await this.authService.createSession(request.user, request);
    return this.respondWithSession(request, response, session);
  }

  @Public()
  @Post("refresh")
  async refresh(
    @Body(new ZodValidationPipe(refreshSchema))
    body: z.infer<typeof refreshSchema>,
    @Req() request: Request,
  ) {
    return this.authService.refreshSession(body.refreshToken, request);
  }

  @Get("me")
  async me(@CurrentActor() actor: any) {
    return actor;
  }

  @Public()
  @Post("logout")
  async logout(
    @Body(new ZodValidationPipe(refreshSchema))
    body: z.infer<typeof refreshSchema>,
  ) {
    return this.authService.logout(body.refreshToken);
  }

  private respondWithSession(
    request: Request,
    response: Response,
    payload: Awaited<ReturnType<ApiAuthService["createSession"]>>,
  ) {
    const returnTo = resolveBrowserAuthReturnTo(request);
    if (!returnTo) {
      return payload;
    }

    response.type("html");
    response.send(
      renderBrowserAuthCompletionPage({
        returnTo,
        payload,
      }),
    );
    return;
  }
}
