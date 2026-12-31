import { EventEmitter } from "node:events";
import Config from "./config/config.js";
import db from "./database/SQLiteService.js";
import PlayerRepository from "./database/repositories/PlayerRepository.js";
import { DiscordApi } from "./discord/DiscordApi.js";
import { OfflineFleet } from "./OfflineFleet.js";
import { bootstrapSecurityEnvironment } from "./security/environment.js";
import KeyringProvider from "./security/KeyringProvider.js";
import { AccessService } from "./services/AccessService.js";
import { AuditService } from "./services/AuditService.js";
import { BotService } from "./services/BotService.js";
import { ContentGuardService } from "./services/ContentGuardService.js";
import { EmojiService } from "./services/EmojiService.js";
import { LicenseService } from "./services/LicenseService.js";
import { NotificationService } from "./services/NotificationService.js";
import { SettingsService } from "./services/SettingsService.js";
import { SubscriptionService } from "./services/SubscriptionService.js";
import { SystemService } from "./services/SystemService.js";
import { TokenService } from "./services/TokenService.js";
import logger from "./utils/logger.js";

const HOUR = 60 * 60_000;

/**
 * The rules of the system, without a user interface. The Discord controller, the API and the
 * simulator each start one and call the same services.
 */
export class Core {
  /** @param {{ discord?: DiscordApi, database?: string }} [options] */
  constructor({ discord, database } = {}) {
    bootstrapSecurityEnvironment();
    this.db = db;
    this.database = database;
    this.events = new EventEmitter({ captureRejections: true });
    this.events.on("error", (error) => logger.error("An event listener failed", "Core", error));
    this.discord =
      discord ??
      new DiscordApi(KeyringProvider.getOptionalSecret("MAIN_CONTROLLER_TOKEN", "BOT_TOKEN"));
    this.fleet = new OfflineFleet();
    this.player = new PlayerRepository();
    this.contentGuard = new ContentGuardService(this);
    this.settings = new SettingsService(this);
    this.audit = new AuditService(this);
    this.notifications = new NotificationService(this);
    this.tokens = new TokenService(this);
    this.bots = new BotService(this);
    this.subscriptions = new SubscriptionService(this);
    this.access = new AccessService(this);
    this.licenses = new LicenseService(this);
    this.emojis = new EmojiService(this);
    this.system = new SystemService(this);
    this.timers = new Set();
    this.stopping = false;
  }

  /** Opens the database and brings it up to date. Nothing talks to Discord yet. */
  async open() {
    await this.db.initialize(this.database);
    this.settings.load();
    this.tokens.rotateKeys();
    const { ok, issues } = this.system.repair();
    if (!ok) {
      for (const issue of issues) logger.warn(`${issue.problem}: ${issue.count}`, "Core");
    }
    return this;
  }

  /** Starts the regular work. Call it once the fleet is attached, so that ended bots stop. */
  startJobs() {
    this._every(Config.MONITORING.SUBSCRIPTION_CHECK_INTERVAL, "Subscription check", () =>
      this.subscriptions.checkExpiry(),
    );
    this._every(HOUR, "Token check", () => this.tokens.checkAll());
    this._every(HOUR, "Maintenance", () => this.system.maintain());
  }

  async close() {
    if (this.stopping) return;
    this.stopping = true;
    for (const timer of this.timers) clearInterval(timer);
    this.timers.clear();
    await this.fleet.shutdown();
    this.db.close();
  }

  /** Runs now and then regularly. A slow run is never started twice. */
  _every(interval, name, work) {
    let running = false;
    const run = async () => {
      if (running || this.stopping) return;
      running = true;
      try {
        await work();
      } catch (error) {
        logger.error(`${name} failed`, "Core", error);
      } finally {
        running = false;
      }
    };
    void run();
    const timer = setInterval(run, interval);
    timer.unref();
    this.timers.add(timer);
  }
}

export default Core;
