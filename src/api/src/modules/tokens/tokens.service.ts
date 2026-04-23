import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import TokenRepository from "../../../../shared/database/repositories/TokenRepository.js";
import { ApiRuntimeService } from "../../runtime/api-runtime.service.js";

@Injectable()
export class TokensService {
  private readonly tokenRepository = new TokenRepository();

  constructor(
    @Inject(ApiRuntimeService)
    private readonly runtime: ApiRuntimeService,
  ) {}

  list(filter = "all") {
    return this.tokenRepository
      .listTokens(filter)
      .map((row: any) => this.tokenRepository.findDetailedBySelector(row.id))
      .filter(Boolean);
  }

  async getPoolHealth() {
    return this.runtime.getContext().tokenLifecycleService.getPoolHealth();
  }

  inspect(tokenSelector: string) {
    const token = this.tokenRepository.findDetailedBySelector(tokenSelector);
    if (!token) {
      throw new NotFoundException("Token not found.");
    }

    return token;
  }

  async create(options: {
    clientId: string;
    token: string;
    notes?: string | null;
    actorUserId: string | null;
  }) {
    return this.runtime
      .getContext()
      .tokenLifecycleService.addValidatedTokenToPool({
        clientId: options.clientId,
        token: options.token,
        notes: options.notes || null,
        actorUserId: options.actorUserId,
      });
  }

  async replaceSecret(options: {
    tokenSelector: string;
    token: string;
    actorUserId: string | null;
    restartAssignedBot?: boolean;
  }) {
    const existing = this.inspect(options.tokenSelector);
    return this.runtime
      .getContext()
      .tokenLifecycleService.replaceValidatedTokenSecret({
        clientId: existing.client_id,
        token: options.token,
        actorUserId: options.actorUserId,
        restartAssignedBot: options.restartAssignedBot === true,
      });
  }

  async setState(options: {
    tokenSelector: string;
    state: string;
    actorUserId: string | null;
  }) {
    return this.runtime.getContext().tokenLifecycleService.setTokenState(options);
  }

  async remove(tokenSelector: string, actorUserId: string | null) {
    return this.runtime.getContext().tokenLifecycleService.removeToken({
      tokenSelector,
      actorUserId,
    });
  }

  async revoke(tokenSelector: string, actorUserId: string | null) {
    return this.runtime.getContext().tokenLifecycleService.revokeToken({
      tokenSelector,
      actorUserId,
    });
  }

  async reassign(
    tokenSelector: string,
    botId: string,
    actorUserId: string | null,
  ) {
    return this.runtime.getContext().tokenLifecycleService.reassignToken({
      tokenSelector,
      botId,
      actorUserId,
    });
  }

  async swap(
    firstTokenSelector: string,
    secondTokenSelector: string,
    actorUserId: string | null,
  ) {
    return this.runtime.getContext().tokenLifecycleService.swapTokens({
      firstTokenSelector,
      secondTokenSelector,
      actorUserId,
    });
  }
}
