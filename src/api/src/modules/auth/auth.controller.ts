import { Body, Controller, Get, Inject, Post, Req, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import type { Request } from "express";
import { Public } from "../../common/decorators/public.decorator.js";
import { CurrentActor } from "../../common/decorators/current-actor.decorator.js";
import { ZodValidationPipe } from "../../common/validation/zod-validation.pipe.js";
import { ApiAuthService } from "./api-auth.service.js";
import { z } from "zod";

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
  @UseGuards(AuthGuard("discord"))
  async discordLogin(@Req() request: Request & { user: any }) {
    return this.authService.createSession(request.user, request);
  }

  @Public()
  @Get("discord/callback")
  @UseGuards(AuthGuard("discord"))
  async discordCallback(@Req() request: Request & { user: any }) {
    return this.authService.createSession(request.user, request);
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
}
