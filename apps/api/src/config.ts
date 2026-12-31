import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const flag = z
  .enum(["true", "false", ""])
  .default("false")
  .transform((value) => value === "true");
const origin = z.url({ protocol: /^https?$/ }).transform((value) => new URL(value).origin);

const schema = z.object({
  NODE_ENV: z.string().default("development"),
  API_PORT: z.coerce.number().int().min(0).max(65_535).default(3001),
  /** 0.0.0.0 makes the API reachable from other computers. Put a proxy with HTTPS before it. */
  API_HOST: z.string().min(1).default("127.0.0.1"),
  API_PUBLIC_URL: origin.optional(),
  DASHBOARD_URL: origin.optional(),
  DISCORD_CLIENT_ID: z.string().optional(),
  DISCORD_CLIENT_SECRET: z.string().optional(),
  API_AUTH_MOCK_DISCORD: flag,
  /** How many proxies stand before the API. Their X-Forwarded-For is believed. */
  API_TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
  API_SERVICE_CLOCK_SKEW_MS: z.coerce.number().int().min(1_000).max(900_000).default(300_000),
});

export type ApiConfig = ReturnType<typeof readConfig>;

/** Reads the environment and refuses to start with settings that would be unsafe. */
export function readConfig(environment: Record<string, string | undefined> = process.env) {
  // An empty line in .env means the same as no line.
  const given = Object.fromEntries(
    Object.entries({
      ...environment,
      DASHBOARD_URL: environment.DASHBOARD_URL || environment.API_FRONTEND_URL,
    }).filter(([, value]) => value),
  );
  const result = schema.safeParse(given);
  if (!result.success) {
    const lines = result.error.issues.map(
      ({ path: [name], message }) => `${String(name)}: ${message}`,
    );
    throw new Error(`The settings of the API are wrong.\n${lines.join("\n")}`);
  }
  const env = result.data;
  const isProduction = env.NODE_ENV === "production";
  if (isProduction && env.API_AUTH_MOCK_DISCORD) {
    throw new Error("API_AUTH_MOCK_DISCORD lets anyone sign in as anyone. Not in production.");
  }
  const publicUrl = env.API_PUBLIC_URL ?? `http://localhost:${env.API_PORT}`;
  return {
    port: env.API_PORT,
    host: env.API_HOST,
    publicUrl,
    /** Where people come back to after signing in. The API can also serve the dashboard itself. */
    dashboardUrl: env.DASHBOARD_URL ?? publicUrl,
    dashboardFiles: path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../../dashboard/dist",
    ),
    discord:
      env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET
        ? { clientId: env.DISCORD_CLIENT_ID, clientSecret: env.DISCORD_CLIENT_SECRET }
        : null,
    isMockLogin: env.API_AUTH_MOCK_DISCORD,
    isSecure: publicUrl.startsWith("https:"),
    trustProxy: env.API_TRUST_PROXY,
    clockSkew: env.API_SERVICE_CLOCK_SKEW_MS,
  };
}
