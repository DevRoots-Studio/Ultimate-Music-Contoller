import { PassportStrategy } from "@nestjs/passport";
import { Injectable, UnauthorizedException } from "@nestjs/common";
import { Strategy as CustomStrategy } from "passport-custom";
import type { Request } from "express";
import type { DiscordProfile } from "./types.js";

@Injectable()
export class DiscordMockStrategy extends PassportStrategy(CustomStrategy, "discord") {
  constructor() {
    super();
  }

  validate(request: Request): DiscordProfile {
    const id = String(
      request.query.mock_discord_id ||
        request.headers["x-mock-discord-id"] ||
        "",
    ).trim();
    if (!id) {
      throw new UnauthorizedException(
        "Mock Discord authentication requires mock_discord_id.",
      );
    }

    const username = String(
      request.query.mock_username ||
        request.headers["x-mock-discord-username"] ||
        `mock-${id.slice(-4)}`,
    );
    const globalName = String(
      request.query.mock_global_name ||
        request.headers["x-mock-discord-global-name"] ||
        username,
    );
    const avatarUrl = String(
      request.query.mock_avatar_url ||
        request.headers["x-mock-discord-avatar-url"] ||
        `https://mock.discord.invalid/${id}.png`,
    );

    return {
      id,
      username,
      globalName,
      avatarUrl,
    };
  }
}
