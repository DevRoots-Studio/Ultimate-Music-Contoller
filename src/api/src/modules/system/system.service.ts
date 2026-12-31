import { Inject, Injectable } from "@nestjs/common";
import { ApiRuntimeService } from "../../runtime/api-runtime.service.js";

@Injectable()
export class SystemService {
  constructor(
    @Inject(ApiRuntimeService)
    private readonly runtime: ApiRuntimeService,
  ) {}

  getStats() {
    return this.runtime.getContext().systemControlService.getLiveStats();
  }

  getValidationReport() {
    return this.runtime.getContext().systemControlService.getValidationReport();
  }

  listAudit(limit: number, category: string | null) {
    return this.runtime.getContext().systemControlService.listAuditLogs({
      limit,
      category,
    });
  }

  listNotifications(limit: number, type: string | null) {
    return this.runtime.getContext().systemControlService.listNotifications({
      limit,
      type,
    });
  }

  clearNotifications(type: string | null, actorUserId: string | null) {
    return this.runtime.getContext().systemControlService.clearNotifications({
      type,
      actorUserId,
    });
  }

  reset(scope: string, actorUserId: string | null) {
    return this.runtime.getContext().systemControlService.resetScope({
      scope,
      actorUserId,
    });
  }
}
