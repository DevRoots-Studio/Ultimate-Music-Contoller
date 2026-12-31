import { Module } from "@nestjs/common";
import { AccessControlModule } from "../../common/guards/access-control.module.js";
import { TokensController } from "./tokens.controller.js";
import { TokensService } from "./tokens.service.js";

@Module({
  imports: [AccessControlModule],
  controllers: [TokensController],
  providers: [TokensService],
})
export class TokensModule {}
