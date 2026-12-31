import "reflect-metadata";
import { json } from "express";
import { NestFactory } from "@nestjs/core";
import { bootstrapSecurityEnvironment } from "@umc/core/security/KeyringProvider.js";
import {
  clearRegisteredApiApplication,
  registerApiApplication,
} from "@umc/core/runtime/ApplicationRuntime.js";
import { fileURLToPath } from "node:url";
import path from "node:path";
import type { INestApplication } from "@nestjs/common";

bootstrapSecurityEnvironment();

export async function createApiApplication(): Promise<INestApplication> {
  const { AppModule } = await import("./app.module.js");
  const app = await NestFactory.create(AppModule, {
    cors: true,
  });

  app.use(
    json({
      verify: (req, _res, buffer) => {
        (req as { rawBody?: Buffer }).rawBody = Buffer.from(buffer);
      },
    }),
  );
  app.setGlobalPrefix("api/v1");

  registerApiApplication(app);
  return app;
}

export async function bootstrapApiServer(options: {
  listen?: boolean;
  port?: number;
} = {}) {
  const app = await createApiApplication();
  const shouldListen = options.listen ?? true;
  if (shouldListen) {
    const port = options.port ?? Number(process.env.API_PORT || 3001);
    await app.listen(port);
  }

  return app;
}

export async function shutdownApiServer(app?: INestApplication | null) {
  const targetApp = app || null;
  if (targetApp?.close) {
    await targetApp.close();
  }
  clearRegisteredApiApplication();
}

const isDirectRun =
  process.argv[1] !== undefined &&
  fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);

if (isDirectRun) {
  bootstrapApiServer().catch((error) => {
    clearRegisteredApiApplication();
    console.error(error);
    process.exit(1);
  });
}
