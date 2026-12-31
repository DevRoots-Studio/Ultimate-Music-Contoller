import "reflect-metadata";
import fs from "node:fs";
import path from "node:path";
import { type DynamicModule, Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD, NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import logger from "@umc/core/utils/logger.js";
import express, { type NextFunction, type Request, type Response } from "express";
import helmet from "helmet";
import { DiscordLogin } from "./auth/DiscordLogin.js";
import { ServiceAccounts } from "./auth/ServiceAccounts.js";
import { Sessions } from "./auth/Sessions.js";
import { AccessGuard, type ApiRequest } from "./http/access.js";
import { ErrorFilter } from "./http/errors.js";
import { LIMITS } from "./http/limits.js";
import { AccountController } from "./routes/account.js";
import { BotsController } from "./routes/bots.js";
import { EventsController } from "./routes/events.js";
import { RedeemController } from "./routes/redeem.js";
import { LicensesController, TokensController } from "./routes/stock.js";
import { SubscriptionsController } from "./routes/subscriptions.js";
import { SystemController } from "./routes/system.js";
import { CONFIG, CORE, type ApiConfig, type Core } from "./tokens.js";

export const CONTROLLERS = [
  AccountController,
  SubscriptionsController,
  BotsController,
  RedeemController,
  TokensController,
  LicensesController,
  SystemController,
  EventsController,
];

@Module({})
export class ApiModule {
  static with(core: Core, config: ApiConfig): DynamicModule {
    return {
      module: ApiModule,
      imports: [ThrottlerModule.forRoot(LIMITS)],
      controllers: CONTROLLERS,
      providers: [
        { provide: CORE, useValue: core },
        { provide: CONFIG, useValue: config },
        Sessions,
        DiscordLogin,
        ServiceAccounts,
        // In this order: too many requests are refused before anything asks the database.
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useClass: AccessGuard },
        { provide: APP_FILTER, useClass: ErrorFilter },
      ],
    };
  }
}

/** Builds the application without opening a port. */
export async function createApp(core: Core, config: ApiConfig) {
  const app = await NestFactory.create<NestExpressApplication>(ApiModule.with(core, config), {
    bodyParser: false,
    logger: {
      log: () => {},
      warn: (message: unknown) => logger.warn(String(message), "API"),
      error: (message: unknown) => logger.error(String(message), "API"),
    },
  });
  app.set("trust proxy", config.trustProxy);
  app.disable("x-powered-by");
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          // Covers and avatars come from many sites.
          "img-src": ["'self'", "data:", "https:"],
          "upgrade-insecure-requests": config.isSecure ? [] : null,
        },
      },
      strictTransportSecurity: config.isSecure,
    }),
  );
  if (config.dashboardUrl !== config.publicUrl) {
    app.enableCors({
      origin: config.dashboardUrl,
      credentials: true,
      allowedHeaders: ["content-type", "x-requested-with"],
    });
  }
  app.use(
    express.json({
      limit: "64kb",
      verify: (request, _response, body) => {
        (request as ApiRequest).rawBody = Buffer.from(body);
      },
    }),
  );
  app.use("/api", (_request: Request, response: Response, next: NextFunction) => {
    response.setHeader("cache-control", "no-store");
    next();
  });
  serveDashboard(app, config.dashboardFiles);
  app.setGlobalPrefix("api/v1");
  return app.init();
}

/** With a built dashboard one address is enough for everything. */
function serveDashboard(app: NestExpressApplication, folder: string) {
  const start = path.join(folder, "index.html");
  if (!fs.existsSync(start)) return;
  // The names of these files change with their contents.
  app.use(
    "/assets",
    express.static(path.join(folder, "assets"), {
      immutable: true,
      maxAge: "1y",
      fallthrough: false,
    }),
  );
  app.use(express.static(folder, { index: false }));
  app.use((request: Request, response: Response, next: NextFunction) => {
    const isPage = request.method === "GET" && !request.path.startsWith("/api/");
    if (!isPage) return next();
    response.setHeader("cache-control", "no-cache");
    response.sendFile(start);
  });
}
