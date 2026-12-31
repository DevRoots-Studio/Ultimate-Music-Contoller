import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Post,
  Query,
} from "@nestjs/common";
import { z } from "zod";
import { CurrentActor } from "../../common/decorators/current-actor.decorator.js";
import {
  AccessControlService,
  PERMISSIONS,
} from "../../common/guards/access-control.service.js";
import { ZodValidationPipe } from "../../common/validation/zod-validation.pipe.js";
import { SystemService } from "./system.service.js";

const clearNotificationsSchema = z.object({
  type: z.string().trim().min(1).nullable().optional(),
});

const resetSchema = z.object({
  scope: z.enum([
    "all",
    "subscriptions",
    "tokens",
    "licenses",
    "notifications",
    "audit",
  ]),
});

@Controller("system")
export class SystemController {
  constructor(
    @Inject(AccessControlService)
    private readonly accessControl: AccessControlService,
    @Inject(SystemService)
    private readonly system: SystemService,
  ) {}

  @Get("stats")
  async stats(@CurrentActor() actor: any) {
    this.accessControl.assertSystemPermission(actor, PERMISSIONS.SYSTEM_AUDIT_READ);
    return this.system.getStats();
  }

  @Get("validation")
  async validation(@CurrentActor() actor: any) {
    this.accessControl.assertSystemPermission(actor, PERMISSIONS.SYSTEM_AUDIT_READ);
    return this.system.getValidationReport();
  }

  @Get("audit")
  async audit(
    @CurrentActor() actor: any,
    @Query("limit") limit = "10",
    @Query("category") category?: string,
  ) {
    this.accessControl.assertSystemPermission(actor, PERMISSIONS.SYSTEM_AUDIT_READ);
    return this.system.listAudit(Number(limit) || 10, category || null);
  }

  @Get("notifications")
  async notifications(
    @CurrentActor() actor: any,
    @Query("limit") limit = "10",
    @Query("type") type?: string,
  ) {
    this.accessControl.assertSystemPermission(
      actor,
      PERMISSIONS.SYSTEM_NOTIFICATIONS_MANAGE,
    );
    return this.system.listNotifications(Number(limit) || 10, type || null);
  }

  @Delete("notifications")
  async clearNotifications(
    @CurrentActor() actor: any,
    @Body(new ZodValidationPipe(clearNotificationsSchema))
    body: z.infer<typeof clearNotificationsSchema>,
  ) {
    this.accessControl.assertSystemPermission(
      actor,
      PERMISSIONS.SYSTEM_NOTIFICATIONS_MANAGE,
    );
    return this.system.clearNotifications(
      body.type || null,
      actor?.type === "user" ? actor.user.discordUserId : null,
    );
  }

  @Post("reset")
  async reset(
    @CurrentActor() actor: any,
    @Body(new ZodValidationPipe(resetSchema))
    body: z.infer<typeof resetSchema>,
  ) {
    this.accessControl.assertSystemPermission(
      actor,
      PERMISSIONS.SYSTEM_RESET_EXECUTE,
    );
    return this.system.reset(
      body.scope,
      actor?.type === "user" ? actor.user.discordUserId : null,
    );
  }
}
