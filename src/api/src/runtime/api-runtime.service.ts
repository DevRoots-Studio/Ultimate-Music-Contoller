import { Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Config from "../../../config/config.js";
import SQLiteService from "../../../shared/database/SQLiteService.js";
import SystemSettingsRepository from "../../../shared/database/repositories/SystemSettingsRepository.js";
import AuditManager from "../../../MainController/managers/AuditManager.js";
import BotProfileManager from "../../../MainController/managers/BotProfileManager.js";
import LicenseManager from "../../../MainController/managers/LicenseManager.js";
import SubscriptionManager from "../../../MainController/managers/SubscriptionManager.js";
import TokenManager from "../../../MainController/managers/TokenManager.js";
import AuthorizationService from "../../../MainController/services/AuthorizationService.js";
import BotControlService from "../../../MainController/services/BotControlService.js";
import IntegrityService from "../../../MainController/services/IntegrityService.js";
import InviteService from "../../../MainController/services/InviteService.js";
import LicenseService from "../../../MainController/services/LicenseService.js";
import NotificationService from "../../../MainController/services/NotificationService.js";
import ProfileService from "../../../MainController/services/ProfileService.js";
import SubscriptionBotService from "../../../MainController/services/SubscriptionBotService.js";
import SubscriptionService from "../../../MainController/services/SubscriptionService.js";
import SystemControlService from "../../../MainController/services/SystemControlService.js";
import TokenLifecycleService from "../../../MainController/services/TokenLifecycleService.js";
import { HeadlessSubControllerManager } from "./headless-sub-controller.manager.js";
import {
  getRegisteredMainController,
  waitForRegisteredMainController,
} from "../../../runtime/ApplicationRuntime.js";

type RuntimeContext = {
  config: typeof Config;
  client: HeadlessDiscordClient;
  sqliteService: typeof SQLiteService;
  systemSettingsRepository: SystemSettingsRepository;
  notificationService: NotificationService;
  auditManager: AuditManager;
  integrityService: IntegrityService;
  tokenManager: TokenManager;
  botProfileManager: BotProfileManager;
  profileService: ProfileService;
  licenseManager: LicenseManager;
  subscriptionManager: SubscriptionManager;
  subscriptionService: SubscriptionService;
  subControllerManager: HeadlessSubControllerManager;
  authorizationService: AuthorizationService;
  licenseService: LicenseService;
  subscriptionBotService: SubscriptionBotService;
  tokenLifecycleService: TokenLifecycleService;
  botControlService: BotControlService;
  systemControlService: SystemControlService;
  inviteService: InviteService;
};

type MessageRecord = {
  recipientId: string;
  payload: unknown;
  createdAt: string;
};

class HeadlessUser {
  constructor(
    public readonly id: string,
    private readonly messageStore: MessageRecord[],
  ) {}

  get username() {
    return `Headless-${this.id.slice(-4)}`;
  }

  displayAvatarURL() {
    return `https://headless.invalid/${this.id}.png`;
  }

  async send(payload: unknown) {
    this.messageStore.push({
      recipientId: this.id,
      payload,
      createdAt: new Date().toISOString(),
    });
  }
}

class HeadlessDiscordClient {
  public readonly messages: MessageRecord[] = [];

  readonly user = {
    id: "headless-main-controller",
    tag: "Headless API",
    displayAvatarURL: () => "https://headless.invalid/main-controller.png",
  };

  readonly users = {
    fetch: async (id: string) => new HeadlessUser(String(id), this.messages),
  };

  readonly channels = {
    fetch: async (_id: string) => ({
      send: async (payload: unknown) => {
        this.messages.push({
          recipientId: "channel",
          payload,
          createdAt: new Date().toISOString(),
        });
      },
    }),
  };

  readonly guilds = {
    cache: {
      size: 0,
      reduce: () => 0,
    },
  };
}

function parseOwnerIds() {
  const envValue = process.env.API_OWNER_IDS || process.env.OWNER_IDS || "";
  const fromEnv = envValue
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  const configured = Array.isArray(Config.PERMISSIONS.OWNER_IDS)
    ? Config.PERMISSIONS.OWNER_IDS.map((value) => String(value))
    : [];

  return [...new Set([...configured, ...fromEnv])];
}

@Injectable()
export class ApiRuntimeService implements OnModuleInit, OnModuleDestroy {
  private context: RuntimeContext | null = null;
  private ownsContext = false;

  async onModuleInit() {
    await this.initialize();
  }

  async onModuleDestroy() {
    await this.shutdown();
  }

  async initialize() {
    if (this.context) {
      return this.context;
    }

    const sharedMainController = getRegisteredMainController();
    if (sharedMainController) {
      this.context = sharedMainController as unknown as RuntimeContext;
      this.ownsContext = false;
      return this.context;
    }

    const waitMs = Number(process.env.API_SHARED_RUNTIME_WAIT_MS || 0);
    if (waitMs > 0) {
      try {
        const awaitedController = await waitForRegisteredMainController(waitMs);
        this.context = awaitedController as unknown as RuntimeContext;
        this.ownsContext = false;
        return this.context;
      } catch {
        // Fallback to standalone runtime when the shared controller is not present.
      }
    }

    this.ownsContext = true;
    if (SQLiteService.initialized) {
      SQLiteService.close();
    }

    const dbName = process.env.API_DB_NAME || "main.db";
    await SQLiteService.initialize(dbName);

    const systemSettingsRepository = new SystemSettingsRepository();
    Config.PERMISSIONS.OWNER_IDS = parseOwnerIds();
    systemSettingsRepository.bootstrapFromLegacy({
      ownerIds: Config.PERMISSIONS.OWNER_IDS,
      embedColor: Config.DISCORD.EMBED_COLORS.DEFAULT,
      ramadanModeEnabled: Config.FEATURES.RAMADAN_MODE_ENABLED,
    });

    const client = new HeadlessDiscordClient();
    const subControllerManager = new HeadlessSubControllerManager();

    const mainController = {
      config: Config,
      client,
      sqliteService: SQLiteService,
      systemSettingsRepository,
      notificationService: null,
      auditManager: null,
      integrityService: null,
      tokenManager: null,
      botProfileManager: null,
      profileService: null,
      licenseManager: null,
      subscriptionManager: null,
      subscriptionService: null,
      subControllerManager,
      authorizationService: null,
      licenseService: null,
      subscriptionBotService: null,
      tokenLifecycleService: null,
      botControlService: null,
      systemControlService: null,
      inviteService: null,
    } as unknown as RuntimeContext;

    const notificationService = new NotificationService(mainController);
    await notificationService.initialize(client as never);
    mainController.notificationService = notificationService;

    const auditManager = new AuditManager(mainController);
    await auditManager.initialize();
    mainController.auditManager = auditManager;

    const integrityService = new IntegrityService(mainController);
    await integrityService.initialize();
    mainController.integrityService = integrityService;

    const tokenManager = new TokenManager(mainController);
    await tokenManager.initialize();
    mainController.tokenManager = tokenManager;

    const botProfileManager = new BotProfileManager(mainController);
    await botProfileManager.initialize();
    mainController.botProfileManager = botProfileManager;

    const profileService = new ProfileService(mainController);
    await profileService.initialize();
    mainController.profileService = profileService;

    const licenseManager = new LicenseManager(mainController);
    await licenseManager.initialize();
    mainController.licenseManager = licenseManager;

    await subControllerManager.initialize(mainController);

    const subscriptionManager = new SubscriptionManager(mainController);
    await subscriptionManager.initialize();
    mainController.subscriptionManager = subscriptionManager;

    const subscriptionService = new SubscriptionService(mainController);
    await subscriptionService.initialize();
    mainController.subscriptionService = subscriptionService;

    const authorizationService = new AuthorizationService(mainController);
    await authorizationService.initialize();
    mainController.authorizationService = authorizationService;

    const licenseService = new LicenseService(mainController);
    await licenseService.initialize();
    mainController.licenseService = licenseService;

    const subscriptionBotService = new SubscriptionBotService(mainController);
    await subscriptionBotService.initialize();
    mainController.subscriptionBotService = subscriptionBotService;

    const tokenLifecycleService = new TokenLifecycleService(mainController);
    await tokenLifecycleService.initialize();
    mainController.tokenLifecycleService = tokenLifecycleService;

    const botControlService = new BotControlService(mainController);
    await botControlService.initialize();
    mainController.botControlService = botControlService;

    const systemControlService = new SystemControlService(mainController);
    await systemControlService.initialize();
    mainController.systemControlService = systemControlService;

    const inviteService = new InviteService(mainController);
    await inviteService.initialize();
    mainController.inviteService = inviteService;

    this.context = mainController;
    return mainController;
  }

  getContext() {
    if (!this.context) {
      throw new Error("API runtime context has not been initialized.");
    }

    return this.context;
  }

  getProjectRoot() {
    const currentFile = fileURLToPath(import.meta.url);
    return path.resolve(path.dirname(currentFile), "../../../..");
  }

  async shutdown() {
    if (!this.context) {
      if (this.ownsContext && SQLiteService.initialized) {
        SQLiteService.close();
      }
      return;
    }

    if (!this.ownsContext) {
      this.context = null;
      return;
    }

    await this.context.subscriptionManager?.shutdown?.();
    await this.context.subControllerManager?.shutdown?.();
    await this.context.notificationService?.shutdown?.();
    SQLiteService.close();
    this.context = null;
    this.ownsContext = false;
  }
}
