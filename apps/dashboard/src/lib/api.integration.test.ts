import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { requestApi } from "./api";
import {
  createInitialFormState,
  getOperationsForSection,
  resolveOperationRequest,
} from "./operations";
import type { DashboardState, UserSession } from "./types";

const apiDir = path.resolve(process.cwd(), "../api");
const dbName = `dashboard-integration-${Date.now()}.db`;
const dbBasePath = path.resolve(apiDir, "database", "sqlite", dbName);
const port = 3417;
const apiBaseUrl = `http://127.0.0.1:${port}/api/v1`;

let serverProcess: ReturnType<typeof spawn> | null = null;

async function waitForServer(url: string) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < 30_000) {
    try {
      const response = await fetch(url);
      if (response.status > 0) {
        return;
      }
    } catch {}

    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  throw new Error("The dashboard integration backend did not start in time.");
}

async function stopServerProcess() {
  if (!serverProcess || serverProcess.killed) {
    return;
  }

  serverProcess.kill();
  await new Promise((resolve) => setTimeout(resolve, 1_500));
  if (serverProcess.exitCode === null) {
    await new Promise<void>((resolve) => {
      const killer = spawn("taskkill", [
        "/pid",
        String(serverProcess?.pid),
        "/T",
        "/F",
      ]);
      killer.once("exit", () => resolve());
    });
  }
}

function createBaseState(): DashboardState {
  return {
    apiBaseUrl,
    activeAuthMode: "user",
    userSession: null,
    serviceSession: null,
  };
}

async function loginOwner() {
  const baseState = createBaseState();
  const loginSnapshot = await requestApi({
    state: baseState,
    authMode: "none",
    path: "auth/discord",
    query: {
      mock_discord_id: "owner-1",
      mock_username: "owner",
      mock_global_name: "Owner One",
    },
  });

  expect(loginSnapshot.ok).toBe(true);
  const session = {
    ...(loginSnapshot.data as Omit<UserSession, "receivedAt">),
    receivedAt: new Date().toISOString(),
  } satisfies UserSession;

  return {
    baseState,
    session,
  };
}

describe("dashboard request core", () => {
  beforeAll(async () => {
    serverProcess = spawn(
      process.execPath,
      [path.resolve(apiDir, "node_modules", "tsx", "dist", "cli.mjs"), "src/main.ts"],
      {
        cwd: apiDir,
        env: {
          ...process.env,
          API_PORT: String(port),
          API_AUTH_MOCK_DISCORD: "true",
          API_DB_NAME: dbName,
          API_JWT_SECRET: "dashboard-test-jwt-secret",
          API_OWNER_IDS: "owner-1",
          API_SERVICE_SECRET_CURRENT_VERSION: "v1",
          API_SERVICE_SECRET_KEY_V1:
            "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
          TOKEN_ENCRYPTION_CURRENT_VERSION: "v1",
          TOKEN_ENCRYPTION_KEY_V1:
            "abcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcd",
        },
        stdio: "pipe",
      },
    );

    await waitForServer(`${apiBaseUrl}/system/stats`);
  });

  afterAll(async () => {
    await stopServerProcess();
    for (const suffix of ["", "-shm", "-wal"]) {
      await fs.rm(`${dbBasePath}${suffix}`, { force: true });
    }
  });

  it("refreshes a stale Discord session against the real backend", async () => {
    const { baseState, session } = await loginOwner();
    let refreshedSession: UserSession | null = null;

    const snapshot = await requestApi({
      state: {
        ...baseState,
        userSession: {
          ...session,
          accessToken: "stale-token",
        },
      },
      authMode: "user",
      path: "auth/me",
      onUserSessionChange: (nextSession) => {
        refreshedSession = nextSession;
      },
    });

    expect(snapshot.ok).toBe(true);
    expect((snapshot.data as { user?: { discordUserId?: string } }).user?.discordUserId).toBe(
      "owner-1",
    );
    expect(refreshedSession).not.toBeNull();
    expect((refreshedSession as UserSession).accessToken).not.toBe("stale-token");
  });

  it("signs service requests against the live backend", async () => {
    const { baseState, session } = await loginOwner();
    const ownerState: DashboardState = {
      ...baseState,
      userSession: session,
      activeAuthMode: "user",
    };

    const createServiceSnapshot = await requestApi({
      state: ownerState,
      authMode: "user",
      method: "POST",
      path: "service-accounts",
      body: {
        id: "svc-test",
        name: "Dashboard integration",
        role: "admin",
        permissions: ["system.audit.read", "system.settings.manage"],
      },
    });

    expect(createServiceSnapshot.ok).toBe(true);
    const secret = (createServiceSnapshot.data as { secret?: string }).secret;
    expect(typeof secret).toBe("string");

    const serviceSnapshot = await requestApi({
      state: {
        ...ownerState,
        activeAuthMode: "service",
        serviceSession: {
          clientId: "svc-test",
          secret: secret as string,
          connectedAt: new Date().toISOString(),
          lastProbeStatus: null,
          lastProbeAt: null,
        },
      },
      authMode: "service",
      path: "system/stats",
    });

    expect(serviceSnapshot.ok).toBe(true);
    expect(serviceSnapshot.status).toBe(200);
  });

  it("prepares operation payloads with API-compatible shapes", () => {
    const createSubscriptionOperation = getOperationsForSection("subscriptions").find(
      (operation) => operation.id === "subscriptions-create",
    );
    expect(createSubscriptionOperation).toBeDefined();

    const createRequest = resolveOperationRequest(
      createSubscriptionOperation!,
      {
        ...createInitialFormState(createSubscriptionOperation!),
        ownerUserId: "owner-1",
        guildId: "guild-1",
        maxBots: "2",
        startsAt: "2026-04-24T12:00",
        endsAt: "2026-04-30T18:30",
        prefix: "!",
      },
    );

    expect(createRequest.path).toBe("subscriptions");
    expect((createRequest.body as { startsAt?: string }).startsAt).toMatch(
      /^2026-04-24T/,
    );
    expect((createRequest.body as { endsAt?: string }).endsAt).toMatch(/^2026-04-30T/);

    const profileUpdateOperation = getOperationsForSection("profiles").find(
      (operation) => operation.id === "profiles-update",
    );
    expect(profileUpdateOperation).toBeDefined();
    expect(() =>
      resolveOperationRequest(profileUpdateOperation!, {
        ...createInitialFormState(profileUpdateOperation!),
        botId: "bot-alpha",
      }),
    ).toThrow("Profile update requires at least one field.");
  });
});
