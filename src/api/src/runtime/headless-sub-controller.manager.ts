type RuntimeBot = {
  botId: string;
  config: {
    serverId: string | null;
    subscription: Record<string, unknown>;
    profile: Record<string, unknown> | null;
  };
  isReady: boolean;
  isOnline(): boolean;
  shutdown(): Promise<void>;
  updateProfile(profileUpdate: Record<string, unknown>): Promise<void>;
};

class HeadlessBotManager {
  readonly bots = new Map<string, RuntimeBot>();
  readonly botErrors = new Map<string, string>();

  constructor(private readonly mainController: any) {}

  async startBot(
    botId: string,
    serverIdOrSubscription: string | Record<string, unknown>,
    maybeSubscription?: Record<string, unknown>,
  ) {
    let serverId: string | null = null;
    let subscription: Record<string, unknown>;

    if (
      typeof serverIdOrSubscription === "object" &&
      serverIdOrSubscription !== null &&
      maybeSubscription == null
    ) {
      subscription = serverIdOrSubscription;
      serverId =
        String(
          (subscription.server_id as string | undefined) ||
            (subscription.serverId as string | undefined) ||
            "",
        ) || null;
    } else {
      serverId =
        typeof serverIdOrSubscription === "string"
          ? serverIdOrSubscription
          : null;
      subscription = maybeSubscription || {};
    }

    if (this.bots.has(botId)) {
      return this.bots.get(botId);
    }

    const profile =
      (await this.mainController.botProfileManager?.getBotProfile(botId)) || null;
    const runtimeBot: RuntimeBot = {
      botId,
      config: {
        serverId,
        subscription,
        profile,
      },
      isReady: true,
      isOnline() {
        return true;
      },
      async shutdown() {
        return;
      },
      async updateProfile(profileUpdate: Record<string, unknown>) {
        runtimeBot.config.profile = {
          ...(runtimeBot.config.profile || {}),
          ...profileUpdate,
        };
      },
    };

    this.bots.set(botId, runtimeBot);
    this.botErrors.delete(botId);
    return runtimeBot;
  }

  async stopBot(botId: string) {
    const bot = this.bots.get(botId);
    if (!bot) {
      return;
    }

    await bot.shutdown();
    this.bots.delete(botId);
  }

  async restartBot(botId: string) {
    const existing = this.bots.get(botId);
    if (!existing) {
      throw new Error(`Bot ${botId} is not running.`);
    }

    const { serverId, subscription } = existing.config;
    await this.stopBot(botId);
    return this.startBot(botId, serverId || subscription, subscription);
  }

  async updateBotProfile(botId: string, profileUpdate: Record<string, unknown>) {
    const bot = this.bots.get(botId);
    if (!bot) {
      return;
    }

    await bot.updateProfile(profileUpdate);
  }

  getBot(botId: string) {
    return this.bots.get(botId);
  }

  getBotError(botId: string) {
    return this.botErrors.get(botId) || null;
  }

  isBotRunning(botId: string) {
    return this.bots.has(botId);
  }

  getBotsForServer(serverId: string) {
    return Array.from(this.bots.values()).filter(
      (bot) => bot.config.serverId === serverId,
    );
  }

  getAvailableBotsForServer(serverId: string) {
    return this.getBotsForServer(serverId);
  }

  getStatistics() {
    const total = this.bots.size;
    return {
      total,
      online: total,
      offline: 0,
    };
  }

  async shutdown() {
    const running = Array.from(this.bots.keys());
    for (const botId of running) {
      await this.stopBot(botId);
    }
  }
}

export class HeadlessSubControllerManager {
  public localSubController: {
    botManager: HeadlessBotManager;
    startBot: HeadlessBotManager["startBot"];
    stopBot: HeadlessBotManager["stopBot"];
    restartBot: HeadlessBotManager["restartBot"];
    updateBotProfile: HeadlessBotManager["updateBotProfile"];
  } | null = null;

  private mainController: any;

  async initialize(mainController: any) {
    this.mainController = mainController;
    const botManager = new HeadlessBotManager(mainController);
    this.localSubController = {
      botManager,
      startBot: botManager.startBot.bind(botManager),
      stopBot: botManager.stopBot.bind(botManager),
      restartBot: botManager.restartBot.bind(botManager),
      updateBotProfile: botManager.updateBotProfile.bind(botManager),
    };
  }

  async startBotInServer(
    botId: string,
    serverId: string | null,
    subscriptionData: Record<string, unknown>,
    context: { skipGuard?: boolean; actorUserId?: string | null; source?: string } = {},
  ) {
    if (
      !context.skipGuard &&
      this.mainController.subscriptionService?.ensureStartable
    ) {
      await this.mainController.subscriptionService.ensureStartable(botId, {
        actorUserId: context.actorUserId || null,
        source: context.source || "headless_start",
        serverId,
      });
    }

    return this.localSubController?.startBot(botId, serverId || subscriptionData, subscriptionData);
  }

  async stopBotInServer(botId: string) {
    return this.localSubController?.stopBot(botId);
  }

  async restartBotInServer(botId: string) {
    return this.localSubController?.restartBot(botId);
  }

  async sendProfileUpdate(
    botId: string,
    _serverId: string | null,
    profileUpdate: Record<string, unknown>,
  ) {
    return this.localSubController?.updateBotProfile(botId, profileUpdate);
  }

  getBotsForServer(serverId: string) {
    return this.localSubController?.botManager.getBotsForServer(serverId) || [];
  }

  getAvailableBotsForServer(serverId: string) {
    return (
      this.localSubController?.botManager.getAvailableBotsForServer(serverId) ||
      []
    );
  }

  getStatistics() {
    return this.localSubController?.botManager.getStatistics() || {
      total: 0,
      online: 0,
      offline: 0,
    };
  }

  async shutdown() {
    await this.localSubController?.botManager.shutdown();
  }
}
