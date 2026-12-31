import { Controller, Get, Param, Patch, Body, Inject, NotFoundException } from "@nestjs/common";
import { z } from "zod";
import { CurrentActor } from "../../common/decorators/current-actor.decorator.js";
import { AccessControlService } from "../../common/guards/access-control.service.js";
import { ZodValidationPipe } from "../../common/validation/zod-validation.pipe.js";
import { ApiAuthService } from "../auth/api-auth.service.js";

const userRoleSchema = z.object({
  role: z.enum(["owner", "admin", "viewer"]),
});

@Controller("users")
export class UsersController {
  constructor(
    @Inject(AccessControlService)
    private readonly accessControl: AccessControlService,
    @Inject(ApiAuthService)
    private readonly authService: ApiAuthService,
  ) {}

  @Get()
  async list(@CurrentActor() actor: any) {
    this.accessControl.assertOwner(actor);
    return this.authService.listUsers();
  }

  @Get(":discordUserId")
  async getById(
    @CurrentActor() actor: any,
    @Param("discordUserId") discordUserId: string,
  ) {
    this.accessControl.assertOwner(actor);
    const user = this.authService.findUserById(discordUserId);
    if (!user) {
      throw new NotFoundException("User not found.");
    }

    return user;
  }

  @Patch(":discordUserId/role")
  async updateRole(
    @CurrentActor() actor: any,
    @Param("discordUserId") discordUserId: string,
    @Body(new ZodValidationPipe(userRoleSchema))
    body: z.infer<typeof userRoleSchema>,
  ) {
    this.accessControl.assertOwner(actor);
    const updated = this.authService.updateUserRole(discordUserId, body.role);
    if (!updated) {
      throw new NotFoundException("User not found.");
    }

    return updated;
  }
}
