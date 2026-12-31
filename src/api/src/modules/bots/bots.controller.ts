import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Post,
} from "@nestjs/common";
import { z } from "zod";
import { CurrentActor } from "../../common/decorators/current-actor.decorator.js";
import {
  AccessControlService,
  PERMISSIONS,
} from "../../common/guards/access-control.service.js";
import { ZodValidationPipe } from "../../common/validation/zod-validation.pipe.js";
import { BotsService } from "./bots.service.js";

const createBotSchema = z.object({
  subscriptionId: z.string().trim().min(1),
  quantity: z.number().int().positive().default(1),
});

const moveBotSchema = z.object({
  targetSubscriptionId: z.string().trim().min(1),
});

const replaceIdentitySchema = z.object({
  replacementBotId: z.string().trim().min(1),
});

const swapIdentitySchema = z.object({
  firstBotId: z.string().trim().min(1),
  secondBotId: z.string().trim().min(1),
});

@Controller("bots")
export class BotsController {
  constructor(
    @Inject(AccessControlService)
    private readonly accessControl: AccessControlService,
    @Inject(BotsService)
    private readonly bots: BotsService,
  ) {}

  @Get()
  async list(@CurrentActor() actor: any) {
    if (
      this.accessControl.hasSystemPermission(
        this.accessControl.ensureAuthenticated(actor),
        PERMISSIONS.SYSTEM_BOT_MANAGE,
      )
    ) {
      return this.bots.listAll();
    }

    if (actor?.type !== "user") {
      this.accessControl.assertSystemPermission(actor, PERMISSIONS.SYSTEM_BOT_MANAGE);
    }

    return this.bots.listForUser(actor.user.discordUserId);
  }

  @Get(":botId")
  async inspect(@CurrentActor() actor: any, @Param("botId") botId: string) {
    await this.accessControl.assertSubscriptionAccess(actor, {
      botId,
      systemPermission: PERMISSIONS.SYSTEM_BOT_MANAGE,
      subscriptionPermission: PERMISSIONS.SUBSCRIPTION_BOT_OPERATE,
    });
    return this.bots.inspect(botId);
  }

  @Post()
  async create(
    @CurrentActor() actor: any,
    @Body(new ZodValidationPipe(createBotSchema))
    body: z.infer<typeof createBotSchema>,
  ) {
    await this.accessControl.assertSubscriptionAccess(actor, {
      subscriptionId: body.subscriptionId,
      systemPermission: PERMISSIONS.SYSTEM_BOT_MANAGE,
      subscriptionPermission: PERMISSIONS.SUBSCRIPTION_MANAGE,
    });
    return this.bots.create({
      subscriptionId: body.subscriptionId,
      quantity: body.quantity,
      actorUserId: actor?.type === "user" ? actor.user.discordUserId : null,
    });
  }

  @Delete(":botId")
  async destroy(@CurrentActor() actor: any, @Param("botId") botId: string) {
    await this.accessControl.assertSubscriptionAccess(actor, {
      botId,
      systemPermission: PERMISSIONS.SYSTEM_BOT_MANAGE,
      subscriptionPermission: PERMISSIONS.SUBSCRIPTION_MANAGE,
    });
    return this.bots.destroy(
      botId,
      actor?.type === "user" ? actor.user.discordUserId : null,
    );
  }

  @Post(":botId/start")
  async start(@CurrentActor() actor: any, @Param("botId") botId: string) {
    await this.accessControl.assertSubscriptionAccess(actor, {
      botId,
      systemPermission: PERMISSIONS.SYSTEM_BOT_MANAGE,
      subscriptionPermission: PERMISSIONS.SUBSCRIPTION_BOT_OPERATE,
    });
    return this.bots.start(
      botId,
      actor?.type === "user" ? actor.user.discordUserId : null,
    );
  }

  @Post(":botId/stop")
  async stop(@CurrentActor() actor: any, @Param("botId") botId: string) {
    await this.accessControl.assertSubscriptionAccess(actor, {
      botId,
      systemPermission: PERMISSIONS.SYSTEM_BOT_MANAGE,
      subscriptionPermission: PERMISSIONS.SUBSCRIPTION_BOT_OPERATE,
    });
    return this.bots.stop(
      botId,
      actor?.type === "user" ? actor.user.discordUserId : null,
    );
  }

  @Post(":botId/restart")
  async restart(@CurrentActor() actor: any, @Param("botId") botId: string) {
    await this.accessControl.assertSubscriptionAccess(actor, {
      botId,
      systemPermission: PERMISSIONS.SYSTEM_BOT_MANAGE,
      subscriptionPermission: PERMISSIONS.SUBSCRIPTION_BOT_OPERATE,
    });
    return this.bots.restart(
      botId,
      actor?.type === "user" ? actor.user.discordUserId : null,
    );
  }

  @Post(":botId/force-stop")
  async forceStop(@CurrentActor() actor: any, @Param("botId") botId: string) {
    this.accessControl.assertSystemPermission(actor, PERMISSIONS.SYSTEM_BOT_MANAGE);
    return this.bots.stop(
      botId,
      actor?.type === "user" ? actor.user.discordUserId : null,
      true,
    );
  }

  @Post(":botId/move")
  async move(
    @CurrentActor() actor: any,
    @Param("botId") botId: string,
    @Body(new ZodValidationPipe(moveBotSchema))
    body: z.infer<typeof moveBotSchema>,
  ) {
    await this.accessControl.assertSubscriptionAccess(actor, {
      botId,
      systemPermission: PERMISSIONS.SYSTEM_BOT_MANAGE,
      subscriptionPermission: PERMISSIONS.SUBSCRIPTION_MANAGE,
    });
    return this.bots.move(
      botId,
      body.targetSubscriptionId,
      actor?.type === "user" ? actor.user.discordUserId : null,
    );
  }

  @Post(":botId/replace-identity")
  async replaceIdentity(
    @CurrentActor() actor: any,
    @Param("botId") botId: string,
    @Body(new ZodValidationPipe(replaceIdentitySchema))
    body: z.infer<typeof replaceIdentitySchema>,
  ) {
    this.accessControl.assertSystemPermission(actor, PERMISSIONS.SYSTEM_BOT_MANAGE);
    return this.bots.replaceIdentity(
      botId,
      body.replacementBotId,
      actor?.type === "user" ? actor.user.discordUserId : null,
    );
  }

  @Post("swap-identities")
  async swapIdentities(
    @CurrentActor() actor: any,
    @Body(new ZodValidationPipe(swapIdentitySchema))
    body: z.infer<typeof swapIdentitySchema>,
  ) {
    this.accessControl.assertSystemPermission(actor, PERMISSIONS.SYSTEM_BOT_MANAGE);
    return this.bots.swapIdentities(
      body.firstBotId,
      body.secondBotId,
      actor?.type === "user" ? actor.user.discordUserId : null,
    );
  }
}
