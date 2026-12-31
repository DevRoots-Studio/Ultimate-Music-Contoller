import type {
  ApiResponseSnapshot,
  AuthMode,
  DashboardState,
  UserSession,
} from "./types";

export const AUTH_MESSAGE_TYPE = "umc:auth:discord";

type RequestOptions = {
  state: DashboardState;
  path: string;
  method?: string;
  authMode?: AuthMode | "none";
  body?: unknown;
  query?: Record<string, string | number | boolean | null | undefined>;
  onUserSessionChange?: (session: UserSession | null) => void;
};

function stringifyQueryValue(
  value: string | number | boolean | null | undefined,
) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  return String(value);
}

function arrayBufferToHex(buffer: ArrayBuffer) {
  return Array.from(new Uint8Array(buffer))
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("");
}

function bytesToBase64Url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function serializeJsonToBase64Url(value: unknown) {
  return bytesToBase64Url(new TextEncoder().encode(JSON.stringify(value)));
}

function normalizeApiBaseUrl(value: string) {
  const parsed = new URL(String(value).trim());
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("The API base URL must use http or https.");
  }

  const pathname = parsed.pathname.replace(/\/+$/g, "");
  return `${parsed.origin}${pathname}${parsed.search}`;
}

export function safeNormalizeApiBaseUrl(value: string) {
  try {
    return normalizeApiBaseUrl(value);
  } catch {
    return value.trim();
  }
}

export function buildApiUrl(
  baseUrl: string,
  path: string,
  query?: Record<string, string | number | boolean | null | undefined>,
) {
  const normalizedBaseUrl = normalizeApiBaseUrl(baseUrl);
  const url = new URL(path.replace(/^\/+/g, ""), `${normalizedBaseUrl}/`);

  for (const [key, rawValue] of Object.entries(query || {})) {
    const value = stringifyQueryValue(rawValue);
    if (value !== null) {
      url.searchParams.set(key, value);
    }
  }

  return url;
}

function createSnapshot(options: {
  response?: Response;
  data: unknown;
  error?: string | null;
  request: ApiResponseSnapshot["request"];
}) {
  return {
    ok: options.response?.ok ?? false,
    status: options.response?.status ?? 0,
    statusText: options.response?.statusText || "Network Error",
    headers: options.response
      ? Object.fromEntries(options.response.headers.entries())
      : {},
    receivedAt: new Date().toISOString(),
    data: options.data,
    error: options.error ?? null,
    request: options.request,
  } satisfies ApiResponseSnapshot;
}

async function parseResponseBody(response: Response) {
  const rawText = await response.text();
  const contentType = response.headers.get("content-type") || "";

  if (contentType.includes("application/json")) {
    try {
      return rawText.trim() === "" ? null : JSON.parse(rawText);
    } catch {
      return rawText;
    }
  }

  return rawText;
}

async function signServicePayload(secret: string, payload: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    {
      name: "HMAC",
      hash: "SHA-256",
    },
    false,
    ["sign"],
  );

  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(payload),
  );
  return arrayBufferToHex(signature);
}

async function createServiceHeaders(options: {
  clientId: string;
  secret: string;
  method: string;
  requestPath: string;
  body?: unknown;
}) {
  const timestamp = Date.now().toString();
  const nonce = crypto.randomUUID();
  const bodyHash =
    options.body === undefined ? "" : serializeJsonToBase64Url(options.body);
  const payload = [
    timestamp,
    nonce,
    options.method.toUpperCase(),
    options.requestPath,
    bodyHash,
  ].join(".");
  const signature = await signServicePayload(options.secret, payload);

  return {
    "x-service-client-id": options.clientId,
    "x-service-timestamp": timestamp,
    "x-service-nonce": nonce,
    "x-service-signature": signature,
  };
}

async function refreshUserSession(baseUrl: string, session: UserSession) {
  const url = buildApiUrl(baseUrl, "auth/refresh");
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      refreshToken: session.refreshToken,
    }),
  });

  if (!response.ok) {
    return null;
  }

  const payload = await parseResponseBody(response);
  if (
    typeof payload !== "object" ||
    payload === null ||
    typeof (payload as { accessToken?: unknown }).accessToken !== "string"
  ) {
    return null;
  }

  return {
    ...(payload as Omit<UserSession, "receivedAt">),
    receivedAt: new Date().toISOString(),
  } satisfies UserSession;
}

async function performRequest(
  options: RequestOptions,
  authMode: AuthMode | "none",
  alreadyRefreshed = false,
): Promise<ApiResponseSnapshot> {
  const method = (options.method || "GET").toUpperCase();
  const url = buildApiUrl(options.state.apiBaseUrl, options.path, options.query);
  const requestPath = `${url.pathname}${url.search}`;
  const request = {
    method,
    path: requestPath,
    url: url.toString(),
    authMode,
    body: options.body,
    query: options.query,
  } satisfies ApiResponseSnapshot["request"];

  try {
    const headers = new Headers({
      Accept: "application/json, text/plain;q=0.8, */*;q=0.5",
    });

    if (options.body !== undefined) {
      headers.set("Content-Type", "application/json");
    }

    if (authMode === "user") {
      const session = options.state.userSession;
      if (!session) {
        return createSnapshot({
          data: null,
          error: "No Discord user session is available.",
          request,
        });
      }

      headers.set("Authorization", `Bearer ${session.accessToken}`);
    }

    if (authMode === "service") {
      const session = options.state.serviceSession;
      if (!session) {
        return createSnapshot({
          data: null,
          error: "No service account credentials are available.",
          request,
        });
      }

      const signedHeaders = await createServiceHeaders({
        clientId: session.clientId,
        secret: session.secret,
        method,
        requestPath,
        body: options.body,
      });
      for (const [key, value] of Object.entries(signedHeaders)) {
        headers.set(key, value);
      }
    }

    const response = await fetch(url, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    const data = await parseResponseBody(response);

    if (
      response.status === 401 &&
      authMode === "user" &&
      !alreadyRefreshed &&
      options.state.userSession
    ) {
      const refreshed = await refreshUserSession(
        options.state.apiBaseUrl,
        options.state.userSession,
      );
      options.onUserSessionChange?.(refreshed);
      if (refreshed) {
        return performRequest(
          {
            ...options,
            state: {
              ...options.state,
              userSession: refreshed,
            },
          },
          authMode,
          true,
        );
      }
    }

    return createSnapshot({
      response,
      data,
      error:
        response.ok || typeof data !== "string"
          ? null
          : data,
      request,
    });
  } catch (error) {
    return createSnapshot({
      data: null,
      error: error instanceof Error ? error.message : "Request failed.",
      request,
    });
  }
}

export async function requestApi(options: RequestOptions) {
  return performRequest(options, options.authMode || options.state.activeAuthMode);
}

export function decodeBrowserAuthPayload(encodedPayload: string) {
  const binary = atob(decodeURIComponent(encodedPayload));
  const bytes = Uint8Array.from(binary, (value) => value.charCodeAt(0));
  const json = new TextDecoder().decode(bytes);
  const payload = JSON.parse(json);

  return {
    ...payload,
    receivedAt: new Date().toISOString(),
  } as UserSession;
}

export function summarizeResponse(snapshot: ApiResponseSnapshot) {
  if (snapshot.ok) {
    return `${snapshot.status} ${snapshot.statusText}`;
  }

  if (snapshot.status > 0) {
    return `${snapshot.status} ${snapshot.statusText}`;
  }

  return snapshot.error || "Request failed.";
}
