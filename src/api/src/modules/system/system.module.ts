import { Module } from "@nestjs/common";
import { AccessControlModule } from "../../common/guards/access-control.module.js";
import { SystemController } from "./system.controller.js";
import { SystemService } from "./system.service.js";

@Module({
  imports: [AccessControlModule],
  controllers: [SystemController],
  providers: [SystemService],
})
export class SystemModule {}
