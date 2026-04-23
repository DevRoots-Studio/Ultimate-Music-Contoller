import { Body, Controller, Get, Inject, Param, Patch, Post } from "@nestjs/common";
import { z } from "zod";
import { CurrentActor } from "../../common/decorators/current-actor.decorator.js";
import {
  AccessControlService,
  PERMISSIONS,
} from "../../common/guards/access-control.service.js";
import { ZodValidationPipe } from "../../common/validation/zod-validation.pipe.js";
import { ProfilesService } from "./profiles.service.js";

const patchProfileSchema = z
  .object({
    name: z.string().trim().max(120).nullable().optional(),
    avatarUrl: z.string().trim().url().nullable().optional(),
    bannerUrl: z.string().trim().url().nullable().optional(),
    statusText: z.string().trim().max(120).nullable().optional(),
    activity: z.string().trim().max(120).nullable().optional(),
    permChannelId: z.string().trim().max(32).nullable().optional(),
    tempChannelId: z.string().trim().max(32).nullable().optional(),
    controlPanelImageUrl: z.string().trim().url().nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one profile field must be provided.",
  });

const clearProfileSchema = z.object({
  fields: z.array(
    z.enum([
      "name",
      "avatarUrl",
      "bannerUrl",
      "statusText",
      "activity",
      "permChannelId",
      "tempChannelId",
      "controlPanelImageUrl",
    ]),
  ),
});

@Controller("profiles")
export class ProfilesController {
  constructor(
    @Inject(AccessControlService)
    private readonly accessControl: AccessControlService,
    @Inject(ProfilesService)
    private readonly profiles: ProfilesService,
  ) {}

  @Get(":botId")
  async inspect(@CurrentActor() actor: any, @Param("botId") botId: string) {
    await this.accessControl.assertSubscriptionAccess(actor, {
      botId,
      systemPermission: PERMISSIONS.SYSTEM_PROFILE_MANAGE,
      subscriptionPermission: PERMISSIONS.SUBSCRIPTION_PROFILE_MANAGE,
    });
    return this.profiles.inspect(botId);
  }

  @Patch(":botId")
  async update(
    @CurrentActor() actor: any,
    @Param("botId") botId: string,
    @Body(new ZodValidationPipe(patchProfileSchema))
    body: z.infer<typeof patchProfileSchema>,
  ) {
    await this.accessControl.assertSubscriptionAccess(actor, {
      botId,
      systemPermission: PERMISSIONS.SYSTEM_PROFILE_MANAGE,
      subscriptionPermission: PERMISSIONS.SUBSCRIPTION_PROFILE_MANAGE,
    });
    return this.profiles.update(
      botId,
      body,
      actor?.type === "user" ? actor.user.discordUserId : null,
    );
  }

  @Post(":botId/clear")
  async clear(
    @CurrentActor() actor: any,
    @Param("botId") botId: string,
    @Body(new ZodValidationPipe(clearProfileSchema))
    body: z.infer<typeof clearProfileSchema>,
  ) {
    await this.accessControl.assertSubscriptionAccess(actor, {
      botId,
      systemPermission: PERMISSIONS.SYSTEM_PROFILE_MANAGE,
      subscriptionPermission: PERMISSIONS.SUBSCRIPTION_PROFILE_MANAGE,
    });
    return this.profiles.clear(
      botId,
      body.fields,
      actor?.type === "user" ? actor.user.discordUserId : null,
    );
  }
}
