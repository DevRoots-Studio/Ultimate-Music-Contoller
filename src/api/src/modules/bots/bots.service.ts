import { Inject, Injectable } from "@nestjs/common";
import SQLiteService from "../../../../shared/database/SQLiteService.js";
import BotRepository from "../../../../shared/database/repositories/BotRepository.js";
import { ApiRuntimeService } from "../../runtime/api-runtime.service.js";

@Injectable()
export class BotsService {
  private readonly botRepository = new BotRepository();

  constructor(
    @Inject(ApiRuntimeService)
    private readonly runtime: ApiRuntimeService,
  ) {}

  async listAll() {
    const rows = this.botRepository.isV2Schema()
      ? SQLiteService.all(
          `SELECT discord_client_id AS bot_id
           FROM bots
           ORDER BY created_at DESC, discord_client_id ASC`,
        )
      : SQLiteService.all(
          `SELECT bot_id
           FROM bots
           ORDER BY created_at DESC, bot_id ASC`,
        );

    return Promise.all(
      rows.map((row) =>
        this.runtime.getContext().botControlService.inspectBot(row.bot_id),
      ),
    );
  }

  async listForUser(userId: string) {
    const subscriptions =
      await this.runtime.getContext().subscriptionManager.getUserSubscriptions(
        userId,
      );
    const botIds = subscriptions.flatMap((subscription: any) =>
      (subscription.bots || []).map((bot: any) => bot.bot_id || bot.botId),
    );

    return Promise.all(
      [...new Set(botIds)].map((botId) =>
        this.runtime.getContext().botControlService.inspectBot(botId),
      ),
    );
  }

  async inspect(botId: string) {
    return this.runtime.getContext().botControlService.inspectBot(botId);
  }

  async create(options: {
    subscriptionId: string;
    quantity: number;
    actorUserId: string | null;
  }) {
    return this.runtime.getContext().botControlService.createBot(options);
  }

  async destroy(botId: string, actorUserId: string | null) {
    return this.runtime.getContext().botControlService.destroyBot({
      botId,
      actorUserId,
    });
  }

  async start(botId: string, actorUserId: string | null, force = false) {
    return this.runtime.getContext().botControlService.startBot({
      botId,
      actorUserId,
      force,
    });
  }

  async stop(botId: string, actorUserId: string | null, force = false) {
    return this.runtime.getContext().botControlService.stopBot({
      botId,
      actorUserId,
      force,
    });
  }

  async restart(botId: string, actorUserId: string | null, force = false) {
    return this.runtime.getContext().botControlService.restartBot({
      botId,
      actorUserId,
      force,
    });
  }

  async move(
    botId: string,
    targetSubscriptionId: string,
    actorUserId: string | null,
  ) {
    return this.runtime.getContext().botControlService.moveBot({
      botId,
      targetSubscriptionId,
      actorUserId,
    });
  }

  async replaceIdentity(
    botId: string,
    replacementBotId: string,
    actorUserId: string | null,
  ) {
    return this.runtime.getContext().botControlService.replaceBotIdentity({
      botId,
      replacementBotId,
      actorUserId,
    });
  }

  async swapIdentities(
    firstBotId: string,
    secondBotId: string,
    actorUserId: string | null,
  ) {
    return this.runtime.getContext().botControlService.swapBotIdentities({
      firstBotId,
      secondBotId,
      actorUserId,
    });
  }
}
