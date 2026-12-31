import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { PassportModule } from "@nestjs/passport";
import { ApiAuthService } from "./api-auth.service.js";
import { ApiCryptoService } from "./api-crypto.service.js";
import { DiscordStrategy } from "./discord.strategy.js";
import { DiscordMockStrategy } from "./discord-mock.strategy.js";

const discordStrategyProvider =
  process.env.API_AUTH_MOCK_DISCORD === "true"
    ? DiscordMockStrategy
    : DiscordStrategy;

@Module({
  imports: [
    PassportModule.register({ session: false }),
    JwtModule.register({}),
  ],
  providers: [ApiAuthService, ApiCryptoService, discordStrategyProvider],
  exports: [ApiAuthService, ApiCryptoService, PassportModule, JwtModule],
})
export class ApiAuthModule {}
