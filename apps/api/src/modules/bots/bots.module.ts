import { Module } from "@nestjs/common";
import { AccessControlModule } from "../../common/guards/access-control.module.js";
import { BotsController } from "./bots.controller.js";
import { BotsService } from "./bots.service.js";

@Module({
  imports: [AccessControlModule],
  controllers: [BotsController],
  providers: [BotsService],
  exports: [BotsService],
})
export class BotsModule {}
