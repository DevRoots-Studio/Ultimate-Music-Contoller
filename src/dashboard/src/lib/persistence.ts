import type { DashboardState } from "./types";

const configuredApiBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim();

export const DEFAULT_API_BASE_URL =
  configuredApiBaseUrl && configuredApiBaseUrl !== ""
    ? configuredApiBaseUrl
    : "http://localhost:3001/api/v1";

const STORAGE_KEY = "ultimate-music-controller.dashboard.v1";

export const defaultDashboardState: DashboardState = {
  apiBaseUrl: DEFAULT_API_BASE_URL,
  activeAuthMode: "user",
  userSession: null,
  serviceSession: null,
};

export function loadDashboardState(): DashboardState {
  if (typeof window === "undefined") {
    return defaultDashboardState;
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return defaultDashboardState;
    }

    const parsed = JSON.parse(raw) as Partial<DashboardState>;
    return {
      apiBaseUrl:
        typeof parsed.apiBaseUrl === "string" && parsed.apiBaseUrl.trim() !== ""
          ? parsed.apiBaseUrl
          : defaultDashboardState.apiBaseUrl,
      activeAuthMode:
        parsed.activeAuthMode === "service" ? "service" : "user",
      userSession: parsed.userSession ?? null,
      serviceSession: parsed.serviceSession ?? null,
    };
  } catch {
    return defaultDashboardState;
  }
}

export function saveDashboardState(state: DashboardState) {
  if (typeof window === "undefined") {
    return;
  }

  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}
