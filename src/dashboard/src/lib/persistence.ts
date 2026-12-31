import { safeNormalizeApiBaseUrl } from "./api";
import type { DashboardState } from "./types";

const configuredApiBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim();
const legacyApiBaseUrls = new Set(["http://localhost:6543/api/v1"]);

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

function resolvePersistedApiBaseUrl(value: unknown) {
  if (typeof value !== "string" || value.trim() === "") {
    return defaultDashboardState.apiBaseUrl;
  }

  const normalized = safeNormalizeApiBaseUrl(value);
  const isHttpUrl =
    normalized.startsWith("http://") || normalized.startsWith("https://");
  if (!isHttpUrl) {
    return defaultDashboardState.apiBaseUrl;
  }

  if (
    configuredApiBaseUrl &&
    legacyApiBaseUrls.has(normalized) &&
    normalized !== defaultDashboardState.apiBaseUrl
  ) {
    return defaultDashboardState.apiBaseUrl;
  }

  return normalized;
}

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
      apiBaseUrl: resolvePersistedApiBaseUrl(parsed.apiBaseUrl),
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
