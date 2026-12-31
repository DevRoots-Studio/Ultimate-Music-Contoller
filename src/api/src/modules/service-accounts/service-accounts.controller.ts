import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Post,
} from "@nestjs/common";
import { z } from "zod";
import { CurrentActor } from "../../common/decorators/current-actor.decorator.js";
import {
  AccessControlService,
  PERMISSIONS,
} from "../../common/guards/access-control.service.js";
import { ZodValidationPipe } from "../../common/validation/zod-validation.pipe.js";
import { ApiAuthService } from "../auth/api-auth.service.js";

const permissionEnum = z.enum(
  Object.values(PERMISSIONS) as [string, ...string[]],
);

const createServiceAccountSchema = z.object({
  id: z.string().trim().min(3).max(64).regex(/^[a-zA-Z0-9:_-]+$/),
  name: z.string().trim().min(1).max(120),
  role: z.enum(["owner", "admin", "viewer"]).default("viewer"),
  permissions: z.array(permissionEnum).default([]),
});

const updateServiceAccountSchema = z.object({
  name: z.string().trim().min(1).max(120),
  role: z.enum(["owner", "admin", "viewer"]),
  status: z.enum(["active", "disabled"]),
  permissions: z.array(permissionEnum),
});

@Controller("service-accounts")
export class ServiceAccountsController {
  constructor(
    @Inject(AccessControlService)
    private readonly accessControl: AccessControlService,
    @Inject(ApiAuthService)
    private readonly authService: ApiAuthService,
  ) {}

  @Get()
  async list(@CurrentActor() actor: any) {
    this.accessControl.assertOwner(actor);
    return this.authService.listServiceAccounts();
  }

  @Get(":id")
  async getById(@CurrentActor() actor: any, @Param("id") id: string) {
    this.accessControl.assertOwner(actor);
    const account = this.authService.findServiceAccountById(id);
    if (!account) {
      throw new NotFoundException("Service account not found.");
    }

    return account;
  }

  @Post()
  async create(
    @CurrentActor() actor: any,
    @Body(new ZodValidationPipe(createServiceAccountSchema))
    body: z.infer<typeof createServiceAccountSchema>,
  ) {
    this.accessControl.assertOwner(actor);
    return this.authService.createServiceAccount({
      id: body.id,
      name: body.name,
      role: body.role,
      permissions: body.permissions as any,
      createdByUserId: actor?.type === "user" ? actor.user.discordUserId : null,
    });
  }

  @Patch(":id")
  async update(
    @CurrentActor() actor: any,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateServiceAccountSchema))
    body: z.infer<typeof updateServiceAccountSchema>,
  ) {
    this.accessControl.assertOwner(actor);
    const updated = this.authService.updateServiceAccount({
      id,
      name: body.name,
      role: body.role,
      status: body.status,
      permissions: body.permissions as any,
    });
    if (!updated) {
      throw new NotFoundException("Service account not found.");
    }

    return updated;
  }

  @Post(":id/rotate-secret")
  async rotateSecret(@CurrentActor() actor: any, @Param("id") id: string) {
    this.accessControl.assertOwner(actor);
    return this.authService.rotateServiceAccountSecret(id);
  }

  @Delete(":id")
  async remove(@CurrentActor() actor: any, @Param("id") id: string) {
    this.accessControl.assertOwner(actor);
    const result = this.authService.deleteServiceAccount(id);
    if (!result?.changes) {
      throw new NotFoundException("Service account not found.");
    }

    return { deleted: true };
  }
}
