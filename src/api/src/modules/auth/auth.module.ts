import { Module } from "@nestjs/common";
import { ApiAuthModule } from "./api-auth.module.js";
import { AuthController } from "./auth.controller.js";
import { DiscordAuthGuard } from "./discord-auth.guard.js";

@Module({
  imports: [ApiAuthModule],
  controllers: [AuthController],
  providers: [DiscordAuthGuard],
})
export class AuthModule {}
