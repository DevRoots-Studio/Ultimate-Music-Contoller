import "reflect-metadata";
import { json } from "express";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module.js";

async function bootstrap() {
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

  const port = Number(process.env.API_PORT || 3001);
  await app.listen(port);
}

bootstrap();
