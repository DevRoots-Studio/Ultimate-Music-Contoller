import { Body, Controller, Delete, Get, Inject, Param, Post, Query } from "@nestjs/common";
import { z } from "zod";
import { CurrentActor } from "../../common/decorators/current-actor.decorator.js";
import {
  AccessControlService,
  PERMISSIONS,
} from "../../common/guards/access-control.service.js";
import { ZodValidationPipe } from "../../common/validation/zod-validation.pipe.js";
import { LicensesService } from "./licenses.service.js";

const createLicenseSchema = z.object({
  duration: z.string().trim().min(1),
  maxUses: z.number().int().positive(),
  maxBots: z.number().int().positive(),
  note: z.string().trim().max(255).optional(),
  expiresAt: z.string().datetime().nullable().optional(),
});

@Controller("licenses")
export class LicensesController {
  constructor(
    @Inject(AccessControlService)
    private readonly accessControl: AccessControlService,
    @Inject(LicensesService)
    private readonly licenses: LicensesService,
  ) {}

  @Get()
  async list(@CurrentActor() actor: any) {
    this.accessControl.assertSystemPermission(
      actor,
      PERMISSIONS.SYSTEM_LICENSE_MANAGE,
    );
    return this.licenses.listAll();
  }

  @Get(":code")
  async inspect(@CurrentActor() actor: any, @Param("code") code: string) {
    this.accessControl.assertSystemPermission(
      actor,
      PERMISSIONS.SYSTEM_LICENSE_MANAGE,
    );
    return this.licenses.inspect(code);
  }

  @Post()
  async create(
    @CurrentActor() actor: any,
    @Body(new ZodValidationPipe(createLicenseSchema))
    body: z.infer<typeof createLicenseSchema>,
  ) {
    this.accessControl.assertSystemPermission(
      actor,
      PERMISSIONS.SYSTEM_LICENSE_MANAGE,
    );
    return this.licenses.create({
      duration: body.duration,
      maxUses: body.maxUses,
      maxBots: body.maxBots,
      note: body.note,
      expiresAt: body.expiresAt,
      actorUserId: actor?.type === "user" ? actor.user.discordUserId : null,
    });
  }

  @Get(":code/usage")
  async usage(
    @CurrentActor() actor: any,
    @Param("code") code: string,
    @Query("limit") limit = "25",
  ) {
    this.accessControl.assertSystemPermission(
      actor,
      PERMISSIONS.SYSTEM_LICENSE_MANAGE,
    );
    return this.licenses.usage(code, Number(limit) || 25);
  }

  @Post(":code/disable")
  async disable(@CurrentActor() actor: any, @Param("code") code: string) {
    this.accessControl.assertSystemPermission(
      actor,
      PERMISSIONS.SYSTEM_LICENSE_MANAGE,
    );
    return this.licenses.disable(
      code,
      actor?.type === "user" ? actor.user.discordUserId : null,
    );
  }

  @Delete(":code")
  async delete(@CurrentActor() actor: any, @Param("code") code: string) {
    this.accessControl.assertSystemPermission(
      actor,
      PERMISSIONS.SYSTEM_LICENSE_MANAGE,
    );
    return this.licenses.delete(
      code,
      actor?.type === "user" ? actor.user.discordUserId : null,
    );
  }
}
