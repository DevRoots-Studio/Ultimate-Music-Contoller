import { Module } from "@nestjs/common";
import { ApiRuntimeModule } from "../../runtime/api-runtime.module.js";
import { ApiAuthModule } from "../../modules/auth/api-auth.module.js";
import { AccessControlService } from "./access-control.service.js";

@Module({
  imports: [ApiRuntimeModule, ApiAuthModule],
  providers: [AccessControlService],
  exports: [AccessControlService],
})
export class AccessControlModule {}
