import { Inject, Injectable } from "@nestjs/common";
import { ApiRuntimeService } from "../../runtime/api-runtime.service.js";

@Injectable()
export class ProfilesService {
  constructor(
    @Inject(ApiRuntimeService)
    private readonly runtime: ApiRuntimeService,
  ) {}

  async inspect(botId: string) {
    return this.runtime.getContext().profileService.inspectManagedProfile(botId);
  }

  async update(
    botId: string,
    patch: Record<string, string | null | undefined>,
    actorUserId: string | null,
  ) {
    return this.runtime.getContext().profileService.updateManagedProfile({
      botId,
      patch,
      actorUserId,
    });
  }

  async clear(botId: string, fields: string[], actorUserId: string | null) {
    return this.runtime.getContext().profileService.clearManagedProfileFields({
      botId,
      fields,
      actorUserId,
    });
  }
}
