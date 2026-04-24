import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_API_BASE_URL,
  defaultDashboardState,
  loadDashboardState,
} from "./persistence";

function stubWindowStorage(value: string | null) {
  const storage = {
    getItem: vi.fn(() => value),
    setItem: vi.fn(),
    removeItem: vi.fn(),
    clear: vi.fn(),
  };

  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      localStorage: storage,
    },
  });

  return storage;
}

describe("dashboard persistence", () => {
  afterEach(() => {
    Reflect.deleteProperty(globalThis, "window");
  });

  it("migrates the legacy localhost api base url to the configured default", () => {
    stubWindowStorage(
      JSON.stringify({
        apiBaseUrl: "http://localhost:6543/api/v1",
        activeAuthMode: "service",
      }),
    );

    const state = loadDashboardState();

    expect(state.apiBaseUrl).toBe(DEFAULT_API_BASE_URL);
    expect(state.apiBaseUrl).toBe("http://localhost:3001/api/v1");
    expect(state.activeAuthMode).toBe("service");
  });

  it("falls back to the default api base when storage contains an invalid value", () => {
    stubWindowStorage(
      JSON.stringify({
        apiBaseUrl: "notaurl",
      }),
    );

    const state = loadDashboardState();

    expect(state.apiBaseUrl).toBe(defaultDashboardState.apiBaseUrl);
  });
});
