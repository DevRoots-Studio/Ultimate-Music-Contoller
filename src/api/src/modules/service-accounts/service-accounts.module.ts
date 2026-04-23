import { Module } from "@nestjs/common";
import { AccessControlModule } from "../../common/guards/access-control.module.js";
import { ApiAuthModule } from "../auth/api-auth.module.js";
import { ServiceAccountsController } from "./service-accounts.controller.js";

@Module({
  imports: [AccessControlModule, ApiAuthModule],
  controllers: [ServiceAccountsController],
})
export class ServiceAccountsModule {}
