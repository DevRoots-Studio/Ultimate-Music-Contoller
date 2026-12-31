import { Module } from "@nestjs/common";
import { AccessControlModule } from "../../common/guards/access-control.module.js";
import { LicensesController } from "./licenses.controller.js";
import { LicensesService } from "./licenses.service.js";

@Module({
  imports: [AccessControlModule],
  controllers: [LicensesController],
  providers: [LicensesService],
})
export class LicensesModule {}
