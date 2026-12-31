import { Inject, Injectable } from "@nestjs/common";
import { ApiRuntimeService } from "../../runtime/api-runtime.service.js";

@Injectable()
export class LicensesService {
  constructor(
    @Inject(ApiRuntimeService)
    private readonly runtime: ApiRuntimeService,
  ) {}

  listAll() {
    return this.runtime.getContext().licenseManager.getAllLicenses();
  }

  inspect(code: string) {
    return this.runtime.getContext().licenseService.inspectCode(code);
  }

  create(options: {
    duration: string;
    maxUses: number;
    maxBots: number;
    note?: string;
    expiresAt?: string | null;
    actorUserId: string | null;
  }) {
    return this.runtime.getContext().licenseService.createManagedCode(options);
  }

  usage(code: string, limit: number) {
    return this.runtime.getContext().licenseService.getUsageByCode(code, limit);
  }

  disable(code: string, actorUserId: string | null) {
    return this.runtime.getContext().licenseService.disableManagedCode({
      code,
      actorUserId,
    });
  }

  delete(code: string, actorUserId: string | null) {
    return this.runtime.getContext().licenseService.deleteManagedCode({
      code,
      actorUserId,
    });
  }
}
