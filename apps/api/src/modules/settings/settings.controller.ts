import { Body, Controller, Delete, Get, Inject, Param, Put } from "@nestjs/common";
import { z } from "zod";
import { CurrentActor } from "../../common/decorators/current-actor.decorator.js";
import {
  AccessControlService,
  PERMISSIONS,
} from "../../common/guards/access-control.service.js";
import { ZodValidationPipe } from "../../common/validation/zod-validation.pipe.js";
import { SettingsService } from "./settings.service.js";

const upsertSettingSchema = z.object({
  value: z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.array(z.any()),
    z.record(z.any()),
  ]),
});

@Controller("settings")
export class SettingsController {
  constructor(
    @Inject(AccessControlService)
    private readonly accessControl: AccessControlService,
    @Inject(SettingsService)
    private readonly settings: SettingsService,
  ) {}

  @Get()
  async list(@CurrentActor() actor: any) {
    this.accessControl.assertSystemPermission(
      actor,
      PERMISSIONS.SYSTEM_SETTINGS_MANAGE,
    );
    return this.settings.listAll();
  }

  @Get(":key")
  async getByKey(@CurrentActor() actor: any, @Param("key") key: string) {
    this.accessControl.assertSystemPermission(
      actor,
      PERMISSIONS.SYSTEM_SETTINGS_MANAGE,
    );
    return this.settings.getByKey(key);
  }

  @Put(":key")
  async upsert(
    @CurrentActor() actor: any,
    @Param("key") key: string,
    @Body(new ZodValidationPipe(upsertSettingSchema))
    body: z.infer<typeof upsertSettingSchema>,
  ) {
    this.accessControl.assertSystemPermission(
      actor,
      PERMISSIONS.SYSTEM_SETTINGS_MANAGE,
    );
    return this.settings.upsert(key, body.value);
  }

  @Delete(":key")
  async delete(@CurrentActor() actor: any, @Param("key") key: string) {
    this.accessControl.assertSystemPermission(
      actor,
      PERMISSIONS.SYSTEM_SETTINGS_MANAGE,
    );
    return this.settings.delete(key);
  }
}
