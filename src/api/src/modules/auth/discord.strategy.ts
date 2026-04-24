import { PassportStrategy } from "@nestjs/passport";
import { Injectable } from "@nestjs/common";
import { Strategy } from "passport-discord";
import type { DiscordProfile } from "./types.js";

@Injectable()
export class DiscordStrategy extends PassportStrategy(Strategy, "discord") {
  constructor() {
    super({
      clientID: process.env.DISCORD_CLIENT_ID || "",
      clientSecret: process.env.DISCORD_CLIENT_SECRET || "",
      callbackURL:
        process.env.DISCORD_CALLBACK_URL ||
        "http://localhost:6543/api/v1/auth/discord/callback",
      scope: ["identify"],
    });
  }

  validate(
    _accessToken: string,
    _refreshToken: string,
    profile: {
      id: string;
      username: string;
      global_name?: string | null;
      avatar?: string | null;
    },
  ): DiscordProfile {
    const avatarUrl = profile.avatar
      ? `https://cdn.discordapp.com/avatars/${profile.id}/${profile.avatar}.png`
      : null;

    return {
      id: String(profile.id),
      username: String(profile.username),
      globalName: profile.global_name || null,
      avatarUrl,
    };
  }
}
