import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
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
import { TokensService } from "./tokens.service.js";

const createTokenSchema = z.object({
  clientId: z.string().trim().min(1),
  token: z.string().trim().min(1),
  notes: z.string().trim().max(255).nullable().optional(),
});

const replaceTokenSecretSchema = z.object({
  token: z.string().trim().min(1),
});

const updateStateSchema = z.object({
  state: z.enum(["active", "broken", "disabled", "revoked"]),
});

const reassignTokenSchema = z.object({
  botId: z.string().trim().min(1),
});

const swapTokensSchema = z.object({
  firstTokenSelector: z.string().trim().min(1),
  secondTokenSelector: z.string().trim().min(1),
});

@Controller("tokens")
export class TokensController {
  constructor(
    @Inject(AccessControlService)
    private readonly accessControl: AccessControlService,
    @Inject(TokensService)
    private readonly tokens: TokensService,
  ) {}

  @Get()
  async list(
    @CurrentActor() actor: any,
    @Query("filter") filter = "all",
  ) {
    this.accessControl.assertSystemPermission(actor, PERMISSIONS.SYSTEM_TOKEN_MANAGE);
    return this.tokens.list(filter);
  }

  @Get("pool-health")
  async poolHealth(@CurrentActor() actor: any) {
    this.accessControl.assertSystemPermission(actor, PERMISSIONS.SYSTEM_TOKEN_MANAGE);
    return this.tokens.getPoolHealth();
  }

  @Get(":tokenSelector")
  async inspect(
    @CurrentActor() actor: any,
    @Param("tokenSelector") tokenSelector: string,
  ) {
    this.accessControl.assertSystemPermission(actor, PERMISSIONS.SYSTEM_TOKEN_MANAGE);
    return this.tokens.inspect(tokenSelector);
  }

  @Post()
  async create(
    @CurrentActor() actor: any,
    @Body(new ZodValidationPipe(createTokenSchema))
    body: z.infer<typeof createTokenSchema>,
  ) {
    this.accessControl.assertSystemPermission(actor, PERMISSIONS.SYSTEM_TOKEN_MANAGE);
    return this.tokens.create({
      clientId: body.clientId,
      token: body.token,
      notes: body.notes,
      actorUserId: actor?.type === "user" ? actor.user.discordUserId : null,
    });
  }

  @Patch(":tokenSelector/secret")
  async replaceSecret(
    @CurrentActor() actor: any,
    @Param("tokenSelector") tokenSelector: string,
    @Body(new ZodValidationPipe(replaceTokenSecretSchema))
    body: z.infer<typeof replaceTokenSecretSchema>,
  ) {
    this.accessControl.assertSystemPermission(actor, PERMISSIONS.SYSTEM_TOKEN_MANAGE);
    return this.tokens.replaceSecret({
      tokenSelector,
      token: body.token,
      actorUserId: actor?.type === "user" ? actor.user.discordUserId : null,
      restartAssignedBot: false,
    });
  }

  @Post(":tokenSelector/rotate")
  async rotate(
    @CurrentActor() actor: any,
    @Param("tokenSelector") tokenSelector: string,
    @Body(new ZodValidationPipe(replaceTokenSecretSchema))
    body: z.infer<typeof replaceTokenSecretSchema>,
  ) {
    this.accessControl.assertSystemPermission(actor, PERMISSIONS.SYSTEM_TOKEN_MANAGE);
    return this.tokens.replaceSecret({
      tokenSelector,
      token: body.token,
      actorUserId: actor?.type === "user" ? actor.user.discordUserId : null,
      restartAssignedBot: true,
    });
  }

  @Patch(":tokenSelector/state")
  async setState(
    @CurrentActor() actor: any,
    @Param("tokenSelector") tokenSelector: string,
    @Body(new ZodValidationPipe(updateStateSchema))
    body: z.infer<typeof updateStateSchema>,
  ) {
    this.accessControl.assertSystemPermission(actor, PERMISSIONS.SYSTEM_TOKEN_MANAGE);
    return this.tokens.setState({
      tokenSelector,
      state: body.state,
      actorUserId: actor?.type === "user" ? actor.user.discordUserId : null,
    });
  }

  @Delete(":tokenSelector")
  async remove(
    @CurrentActor() actor: any,
    @Param("tokenSelector") tokenSelector: string,
  ) {
    this.accessControl.assertSystemPermission(actor, PERMISSIONS.SYSTEM_TOKEN_MANAGE);
    return this.tokens.remove(
      tokenSelector,
      actor?.type === "user" ? actor.user.discordUserId : null,
    );
  }

  @Post(":tokenSelector/revoke")
  async revoke(
    @CurrentActor() actor: any,
    @Param("tokenSelector") tokenSelector: string,
  ) {
    this.accessControl.assertSystemPermission(actor, PERMISSIONS.SYSTEM_TOKEN_MANAGE);
    return this.tokens.revoke(
      tokenSelector,
      actor?.type === "user" ? actor.user.discordUserId : null,
    );
  }

  @Post(":tokenSelector/reassign")
  async reassign(
    @CurrentActor() actor: any,
    @Param("tokenSelector") tokenSelector: string,
    @Body(new ZodValidationPipe(reassignTokenSchema))
    body: z.infer<typeof reassignTokenSchema>,
  ) {
    this.accessControl.assertSystemPermission(actor, PERMISSIONS.SYSTEM_TOKEN_MANAGE);
    return this.tokens.reassign(
      tokenSelector,
      body.botId,
      actor?.type === "user" ? actor.user.discordUserId : null,
    );
  }

  @Post("swap")
  async swap(
    @CurrentActor() actor: any,
    @Body(new ZodValidationPipe(swapTokensSchema))
    body: z.infer<typeof swapTokensSchema>,
  ) {
    this.accessControl.assertSystemPermission(actor, PERMISSIONS.SYSTEM_TOKEN_MANAGE);
    return this.tokens.swap(
      body.firstTokenSelector,
      body.secondTokenSelector,
      actor?.type === "user" ? actor.user.discordUserId : null,
    );
  }
}
