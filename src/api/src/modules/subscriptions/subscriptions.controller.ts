import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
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
import { SubscriptionsService } from "./subscriptions.service.js";

const createSubscriptionSchema = z.object({
  ownerUserId: z.string().trim().min(1),
  guildId: z.string().trim().min(1),
  maxBots: z.number().int().positive(),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  prefix: z.string().max(32).optional(),
});

const patchSubscriptionSchema = z
  .object({
    prefix: z.string().max(32).optional(),
    maxBots: z.number().int().positive().optional(),
    ownerUserId: z.string().trim().min(1).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field must be provided.",
  });

const durationSchema = z.object({
  duration: z.string().trim().min(1),
});

const restoreSchema = z.object({
  duration: z.string().trim().min(1).nullable().optional(),
});

const adminSchema = z.object({
  userId: z.string().trim().min(1),
});

@Controller("subscriptions")
export class SubscriptionsController {
  constructor(
    @Inject(AccessControlService)
    private readonly accessControl: AccessControlService,
    @Inject(SubscriptionsService)
    private readonly subscriptions: SubscriptionsService,
  ) {}

  @Get()
  async list(@CurrentActor() actor: any) {
    if (
      this.accessControl.hasSystemPermission(
        this.accessControl.ensureAuthenticated(actor),
        PERMISSIONS.SYSTEM_SUBSCRIPTION_MANAGE,
      )
    ) {
      return this.subscriptions.listAll();
    }

    if (actor?.type !== "user") {
      this.accessControl.assertSystemPermission(
        actor,
        PERMISSIONS.SYSTEM_SUBSCRIPTION_MANAGE,
      );
    }

    return this.subscriptions.listForUser(actor.user.discordUserId);
  }

  @Get(":subscriptionId")
  async getById(
    @CurrentActor() actor: any,
    @Param("subscriptionId") subscriptionId: string,
  ) {
    await this.accessControl.assertSubscriptionAccess(actor, {
      subscriptionId,
      systemPermission: PERMISSIONS.SYSTEM_SUBSCRIPTION_MANAGE,
      subscriptionPermission: PERMISSIONS.SUBSCRIPTION_MANAGE,
    });
    return this.subscriptions.getById(subscriptionId);
  }

  @Post()
  async create(
    @CurrentActor() actor: any,
    @Body(new ZodValidationPipe(createSubscriptionSchema))
    body: z.infer<typeof createSubscriptionSchema>,
  ) {
    this.accessControl.assertSystemPermission(
      actor,
      PERMISSIONS.SYSTEM_SUBSCRIPTION_MANAGE,
    );
    return this.subscriptions.create({
      ownerUserId: body.ownerUserId,
      guildId: body.guildId,
      maxBots: body.maxBots,
      startsAt: body.startsAt,
      endsAt: body.endsAt,
      prefix: body.prefix,
      actorUserId: actor?.type === "user" ? actor.user.discordUserId : null,
    });
  }

  @Patch(":subscriptionId")
  async update(
    @CurrentActor() actor: any,
    @Param("subscriptionId") subscriptionId: string,
    @Body(new ZodValidationPipe(patchSubscriptionSchema))
    body: z.infer<typeof patchSubscriptionSchema>,
  ) {
    await this.accessControl.assertSubscriptionAccess(actor, {
      subscriptionId,
      systemPermission: PERMISSIONS.SYSTEM_SUBSCRIPTION_MANAGE,
      subscriptionPermission: PERMISSIONS.SUBSCRIPTION_MANAGE,
      requireOwner: body.ownerUserId !== undefined,
    });
    return this.subscriptions.update(
      subscriptionId,
      body,
      actor?.type === "user" ? actor.user.discordUserId : null,
    );
  }

  @Delete(":subscriptionId")
  async remove(
    @CurrentActor() actor: any,
    @Param("subscriptionId") subscriptionId: string,
  ) {
    await this.accessControl.assertSubscriptionAccess(actor, {
      subscriptionId,
      systemPermission: PERMISSIONS.SYSTEM_SUBSCRIPTION_MANAGE,
      subscriptionPermission: PERMISSIONS.SUBSCRIPTION_MANAGE,
      requireOwner: true,
    });
    return this.subscriptions.delete(
      subscriptionId,
      actor?.type === "user" ? actor.user.discordUserId : null,
    );
  }

  @Post(":subscriptionId/extend")
  async extend(
    @CurrentActor() actor: any,
    @Param("subscriptionId") subscriptionId: string,
    @Body(new ZodValidationPipe(durationSchema))
    body: z.infer<typeof durationSchema>,
  ) {
    await this.accessControl.assertSubscriptionAccess(actor, {
      subscriptionId,
      systemPermission: PERMISSIONS.SYSTEM_SUBSCRIPTION_MANAGE,
      subscriptionPermission: PERMISSIONS.SUBSCRIPTION_MANAGE,
    });
    return this.subscriptions.extend(subscriptionId, body.duration);
  }

  @Post(":subscriptionId/reduce")
  async reduce(
    @CurrentActor() actor: any,
    @Param("subscriptionId") subscriptionId: string,
    @Body(new ZodValidationPipe(durationSchema))
    body: z.infer<typeof durationSchema>,
  ) {
    await this.accessControl.assertSubscriptionAccess(actor, {
      subscriptionId,
      systemPermission: PERMISSIONS.SYSTEM_SUBSCRIPTION_MANAGE,
      subscriptionPermission: PERMISSIONS.SUBSCRIPTION_MANAGE,
    });
    return this.subscriptions.reduce(subscriptionId, body.duration);
  }

  @Post(":subscriptionId/freeze")
  async freeze(
    @CurrentActor() actor: any,
    @Param("subscriptionId") subscriptionId: string,
  ) {
    await this.accessControl.assertSubscriptionAccess(actor, {
      subscriptionId,
      systemPermission: PERMISSIONS.SYSTEM_SUBSCRIPTION_MANAGE,
      subscriptionPermission: PERMISSIONS.SUBSCRIPTION_MANAGE,
    });
    return this.subscriptions.freeze(subscriptionId);
  }

  @Post(":subscriptionId/unfreeze")
  async unfreeze(
    @CurrentActor() actor: any,
    @Param("subscriptionId") subscriptionId: string,
  ) {
    await this.accessControl.assertSubscriptionAccess(actor, {
      subscriptionId,
      systemPermission: PERMISSIONS.SYSTEM_SUBSCRIPTION_MANAGE,
      subscriptionPermission: PERMISSIONS.SUBSCRIPTION_MANAGE,
    });
    return this.subscriptions.unfreeze(subscriptionId);
  }

  @Post(":subscriptionId/cancel")
  async cancel(
    @CurrentActor() actor: any,
    @Param("subscriptionId") subscriptionId: string,
  ) {
    await this.accessControl.assertSubscriptionAccess(actor, {
      subscriptionId,
      systemPermission: PERMISSIONS.SYSTEM_SUBSCRIPTION_MANAGE,
      subscriptionPermission: PERMISSIONS.SUBSCRIPTION_MANAGE,
    });
    return this.subscriptions.cancel(subscriptionId);
  }

  @Post(":subscriptionId/restore")
  async restore(
    @CurrentActor() actor: any,
    @Param("subscriptionId") subscriptionId: string,
    @Body(new ZodValidationPipe(restoreSchema))
    body: z.infer<typeof restoreSchema>,
  ) {
    await this.accessControl.assertSubscriptionAccess(actor, {
      subscriptionId,
      systemPermission: PERMISSIONS.SYSTEM_SUBSCRIPTION_MANAGE,
      subscriptionPermission: PERMISSIONS.SUBSCRIPTION_MANAGE,
    });
    return this.subscriptions.restore(subscriptionId, body.duration || null);
  }

  @Post(":subscriptionId/admins")
  async addAdmin(
    @CurrentActor() actor: any,
    @Param("subscriptionId") subscriptionId: string,
    @Body(new ZodValidationPipe(adminSchema))
    body: z.infer<typeof adminSchema>,
  ) {
    await this.accessControl.assertSubscriptionAccess(actor, {
      subscriptionId,
      systemPermission: PERMISSIONS.SYSTEM_SUBSCRIPTION_MANAGE,
      subscriptionPermission: PERMISSIONS.SUBSCRIPTION_MANAGE,
      requireOwner: true,
    });
    return this.subscriptions.addAdmin(
      subscriptionId,
      body.userId,
      actor?.type === "user" ? actor.user.discordUserId : null,
    );
  }

  @Delete(":subscriptionId/admins/:userId")
  async removeAdmin(
    @CurrentActor() actor: any,
    @Param("subscriptionId") subscriptionId: string,
    @Param("userId") userId: string,
  ) {
    await this.accessControl.assertSubscriptionAccess(actor, {
      subscriptionId,
      systemPermission: PERMISSIONS.SYSTEM_SUBSCRIPTION_MANAGE,
      subscriptionPermission: PERMISSIONS.SUBSCRIPTION_MANAGE,
      requireOwner: true,
    });
    return this.subscriptions.removeAdmin(
      subscriptionId,
      userId,
      actor?.type === "user" ? actor.user.discordUserId : null,
    );
  }
}
