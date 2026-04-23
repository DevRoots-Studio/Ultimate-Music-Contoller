import { Global, Module } from "@nestjs/common";
import { ApiRuntimeService } from "./api-runtime.service.js";

@Global()
@Module({
  providers: [ApiRuntimeService],
  exports: [ApiRuntimeService],
})
export class ApiRuntimeModule {}
