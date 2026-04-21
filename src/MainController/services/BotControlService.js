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
    const botIds =
      await this.mainController.subscriptionBotService.provisionBots({
        subscriptionId,
        quantity,
        actorUserId,
        source: "system_bot_create",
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

  async moveBot({ botId, targetSubscriptionId, actorUserId }) {
    const currentSubscription =
      await this.mainController.subscriptionManager.getSubscription(botId);
    if (!currentSubscription) {
      throw new Error("Bot subscription not found.");
    }

    const targetSubscription =
      await this.mainController.subscriptionManager.getSubscription(
        targetSubscriptionId,
      );
    if (!targetSubscription) {
      throw new Error("Target subscription not found.");
    }

    if (currentSubscription.id === targetSubscription.id) {
      return this.inspectBot(botId);
    }

    const targetState =
      await this.mainController.subscriptionManager.checkSubscription(
        targetSubscription.id,
      );
    if (!targetState.valid) {
      throw new Error(
        `Cannot move bot into a subscription that is ${targetState.reason}.`,
      );
    }

    const targetBotCount =
      (targetSubscription.bots || []).length ||
      (targetSubscription.botId ? 1 : 0);
    const targetMaxBots =
      targetSubscription.max_bots ?? targetSubscription.maxBots ?? 1;
    if (targetBotCount >= targetMaxBots) {
      throw new Error(
        "Target subscription is already at maximum bot capacity.",
      );
    }

    const wasRunning = this._isBotRunning(botId);
    const currentToken =
      this.tokenRepository.findByAssignedBotId(botId) || null;

    if (wasRunning) {
      await this.mainController.subControllerManager.stopBotInServer(botId);
    }

    this.mainController.subscriptionManager.subscriptionRepository.upsertBotAssignment(
      {
        subscriptionId: targetSubscription.id,
        botId,
        serverId:
          targetSubscription.server_id || targetSubscription.serverId || null,
      },
    );

    if (currentToken?.id) {
      this.tokenRepository.assignTokenToBot({
        tokenIdOrClientId: currentToken.id,
        botId,
        subscriptionId: targetSubscription.id,
      });
    }

    if (wasRunning) {
      const refreshedSubscription =
        await this.mainController.subscriptionManager.getSubscription(botId);
      await this.mainController.subControllerManager.startBotInServer(
        botId,
        refreshedSubscription.server_id ||
          refreshedSubscription.serverId ||
          null,
        refreshedSubscription,
        {
          actorUserId,
          source: "system_bot_move",
        },
      );
    }

    await this._audit("System Bot Moved", actorUserId, {
      botId,
      previousSubscriptionId: currentSubscription.id,
      targetSubscriptionId: targetSubscription.id,
    });

    return this.inspectBot(botId);
  }

  async replaceBotIdentity({ botId, replacementBotId, actorUserId }) {
    if (botId === replacementBotId) {
      throw new Error("Replacement bot ID must be different.");
    }

    const subscription =
      await this.mainController.subscriptionManager.getSubscription(botId);
    if (!subscription) {
      throw new Error("Bot subscription not found.");
    }

    const wasRunning = this._isBotRunning(botId);
    if (wasRunning) {
      await this.mainController.subControllerManager.stopBotInServer(botId);
    }

    await this.mainController.tokenManager.migrateBotData(
      botId,
      replacementBotId,
    );

    const migratedSubscription =
      await this.mainController.subscriptionManager.getSubscription(
        replacementBotId,
      );
    if (wasRunning && migratedSubscription) {
      await this.mainController.subscriptionService.ensureStartable(
        replacementBotId,
        {
          actorUserId,
          source: "system_bot_replace_identity",
          serverId:
            migratedSubscription.server_id ||
            migratedSubscription.serverId ||
            null,
        },
      );
      await this.mainController.subControllerManager.startBotInServer(
        replacementBotId,
        migratedSubscription.server_id || migratedSubscription.serverId || null,
        migratedSubscription,
        {
          actorUserId,
          source: "system_bot_replace_identity",
          skipGuard: true,
        },
      );
    }

    await this._audit("System Bot Identity Replaced", actorUserId, {
      previousBotId: botId,
      replacementBotId,
      subscriptionId: migratedSubscription?.id || subscription.id,
    });

    return this.inspectBot(replacementBotId);
  }

  async swapBotIdentities({ firstBotId, secondBotId, actorUserId }) {
    if (firstBotId === secondBotId) {
      throw new Error("Choose two different bot IDs to swap.");
    }

    const firstSubscription =
      await this.mainController.subscriptionManager.getSubscription(firstBotId);
    const secondSubscription =
      await this.mainController.subscriptionManager.getSubscription(
        secondBotId,
      );
    if (!firstSubscription || !secondSubscription) {
      throw new Error("Both bots must belong to subscriptions.");
    }

    const firstWasRunning = this._isBotRunning(firstBotId);
    const secondWasRunning = this._isBotRunning(secondBotId);

    if (firstWasRunning) {
      await this.mainController.subControllerManager.stopBotInServer(
        firstBotId,
      );
    }
    if (secondWasRunning) {
      await this.mainController.subControllerManager.stopBotInServer(
        secondBotId,
      );
    }

    const temporaryBotId = `swap_tmp_${Date.now()}`;
    await this.mainController.tokenManager.migrateBotData(
      firstBotId,
      temporaryBotId,
    );
    await this.mainController.tokenManager.migrateBotData(
      secondBotId,
      firstBotId,
    );
    await this.mainController.tokenManager.migrateBotData(
      temporaryBotId,
      secondBotId,
    );

    if (firstWasRunning) {
      const migratedFirstSubscription =
        await this.mainController.subscriptionManager.getSubscription(
          firstBotId,
        );
      await this.mainController.subscriptionService.ensureStartable(
        firstBotId,
        {
          actorUserId,
          source: "system_bot_swap_identity",
          serverId:
            migratedFirstSubscription.server_id ||
            migratedFirstSubscription.serverId ||
            null,
        },
      );
      await this.mainController.subControllerManager.startBotInServer(
        firstBotId,
        migratedFirstSubscription.server_id ||
          migratedFirstSubscription.serverId ||
          null,
        migratedFirstSubscription,
        {
          actorUserId,
          source: "system_bot_swap_identity",
          skipGuard: true,
        },
      );
    }

    if (secondWasRunning) {
      const migratedSecondSubscription =
        await this.mainController.subscriptionManager.getSubscription(
          secondBotId,
        );
      await this.mainController.subscriptionService.ensureStartable(
        secondBotId,
        {
          actorUserId,
          source: "system_bot_swap_identity",
          serverId:
            migratedSecondSubscription.server_id ||
            migratedSecondSubscription.serverId ||
            null,
        },
      );
      await this.mainController.subControllerManager.startBotInServer(
        secondBotId,
        migratedSecondSubscription.server_id ||
          migratedSecondSubscription.serverId ||
          null,
        migratedSecondSubscription,
        {
          actorUserId,
          source: "system_bot_swap_identity",
          skipGuard: true,
        },
      );
    }

    await this._audit("System Bot Identities Swapped", actorUserId, {
      firstBotId,
      secondBotId,
    });

    return {
      first: await this.inspectBot(firstBotId),
      second: await this.inspectBot(secondBotId),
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

    await this._audit(
      force ? "System Bot Force Started" : "System Bot Started",
      actorUserId,
      {
        botId,
        subscriptionId: subscription.id,
        serverId,
      },
    );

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

    await this._audit(
      force ? "System Bot Force Killed" : "System Bot Stopped",
      actorUserId,
      {
        botId,
        subscriptionId: subscription.id,
        serverId: subscription.server_id || subscription.serverId || null,
      },
    );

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

  _isBotRunning(botId) {
    return Boolean(
      this.mainController.subControllerManager?.localSubController?.botManager?.isBotRunning?.(
        botId,
      ),
    );
  }
}

export default BotControlService;
