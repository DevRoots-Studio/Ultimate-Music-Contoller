import { Module } from "@nestjs/common";
import { AccessControlModule } from "../../common/guards/access-control.module.js";
import { SettingsController } from "./settings.controller.js";
import { SettingsService } from "./settings.service.js";

@Module({
  imports: [AccessControlModule],
  controllers: [SettingsController],
  providers: [SettingsService],
})
export class SettingsModule {}
