import TokenRepository from "../../shared/database/repositories/TokenRepository.js";
import logger from "../../shared/utils/logger.js";

class BotControlService {
  constructor(mainController) {
    this.mainController = mainController;
    this.tokenRepository = new TokenRepository();
  }

  async initialize() {
    logger.info("Initializing Bot Control Service...", "BotControlService");
    logger.success("Bot Control Service initialized", "BotControlService");
  }

  async inspectBot(botId) {
    const subscription =
      await this.mainController.subscriptionManager.getSubscription(botId);
    if (!subscription) {
      throw new Error("Bot subscription not found.");
    }

    const runtimeConfig =
      await this.mainController.subscriptionManager.getRuntimeConfig(botId);
    const botManager =
      this.mainController.subControllerManager?.localSubController?.botManager;
    const token = this.tokenRepository.findByAssignedBotId(botId) || null;
    const botError = botManager?.getBotError?.(botId) || null;

    return {
      botId,
      running: Boolean(botManager?.isBotRunning?.(botId)),
      startupError:
        typeof botError === "string" ? botError : botError?.message || null,
      subscription,
      runtimeConfig,
      token,
    };
  }

  async createBot({ subscriptionId, quantity = 1, actorUserId }) {
    const botIds = await this.mainController.subscriptionBotService.provisionBots({
      subscriptionId,
      quantity,
      actorUserId,
    });
    const subscription =
      await this.mainController.subscriptionManager.getSubscription(
        subscriptionId,
      );

    await this._audit("System Bot Created", actorUserId, {
      subscriptionId,
      quantity,
      botIds,
    });

    return {
      subscription,
      botIds,
    };
  }

  async destroyBot({ botId, actorUserId }) {
    const subscription =
      await this.mainController.subscriptionManager.getSubscription(botId);
    if (!subscription) {
      throw new Error("Bot subscription not found.");
    }

    await this.mainController.subscriptionBotService.deprovisionBots({
      subscriptionId: subscription.id,
      botIds: [botId],
      actorUserId,
      serverId: subscription.server_id || subscription.serverId || null,
    });

    await this._audit("System Bot Destroyed", actorUserId, {
      botId,
      subscriptionId: subscription.id,
    });

    return {
      botId,
      subscriptionId: subscription.id,
    };
  }

  async startBot({ botId, actorUserId, force = false }) {
    const subscription =
      await this.mainController.subscriptionManager.getSubscription(botId);
    if (!subscription) {
      throw new Error("Bot subscription not found.");
    }

    const serverId = subscription.server_id || subscription.serverId || null;
    const context = {
      actorUserId,
      source: force ? "system_bot_force_start" : "system_bot_start",
      serverId,
      skipGuard: force,
    };

    if (!force) {
      await this.mainController.subscriptionService.ensureStartable(
        botId,
        context,
      );
    }

    await this.mainController.subControllerManager.startBotInServer(
      botId,
      serverId,
      subscription,
      context,
    );

    await this._audit(force ? "System Bot Force Started" : "System Bot Started", actorUserId, {
      botId,
      subscriptionId: subscription.id,
      serverId,
    });

    return this.inspectBot(botId);
  }

  async stopBot({ botId, actorUserId, force = false }) {
    const subscription =
      await this.mainController.subscriptionManager.getSubscription(botId);
    if (!subscription) {
      throw new Error("Bot subscription not found.");
    }

    if (force) {
      await this.mainController.subControllerManager.localSubController.stopBot(
        botId,
      );
    } else {
      await this.mainController.subControllerManager.stopBotInServer(botId);
    }

    await this._audit(force ? "System Bot Force Killed" : "System Bot Stopped", actorUserId, {
      botId,
      subscriptionId: subscription.id,
      serverId: subscription.server_id || subscription.serverId || null,
    });

    return this.inspectBot(botId);
  }

  async restartBot({ botId, actorUserId, force = false }) {
    const subscription =
      await this.mainController.subscriptionManager.getSubscription(botId);
    if (!subscription) {
      throw new Error("Bot subscription not found.");
    }

    const serverId = subscription.server_id || subscription.serverId || null;
    const context = {
      actorUserId,
      source: force ? "system_bot_force_restart" : "system_bot_restart",
      serverId,
      skipGuard: force,
    };

    if (force) {
      await this.mainController.subControllerManager.localSubController.stopBot(
        botId,
      );
      await this.mainController.subControllerManager.localSubController.startBot(
        botId,
        subscription,
      );
    } else {
      await this.mainController.subscriptionService.ensureStartable(
        botId,
        context,
      );
      await this.mainController.subControllerManager.stopBotInServer(botId);
      await this.mainController.subControllerManager.startBotInServer(
        botId,
        serverId,
        subscription,
        { ...context, skipGuard: true },
      );
    }

    await this._audit(
      force ? "System Bot Force Restarted" : "System Bot Restarted",
      actorUserId,
      {
        botId,
        subscriptionId: subscription.id,
        serverId,
      },
    );

    return this.inspectBot(botId);
  }

  async _audit(action, actorUserId, details) {
    await this.mainController.auditManager?.log({
      category: "high",
      action,
      userId: actorUserId,
      details,
    });
  }
}

export default BotControlService;
