import { Module } from "@nestjs/common";
import { ApiAuthModule } from "./api-auth.module.js";
import { AuthController } from "./auth.controller.js";

@Module({
  imports: [ApiAuthModule],
  controllers: [AuthController],
})
export class AuthModule {}
