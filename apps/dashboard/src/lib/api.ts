import type { ErrorBody } from "@umc/api/contract";

/** Empty when the API serves this page itself. Otherwise its address, for example https://api.example. */
const HOST = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");
export const API = `${HOST}/api/v1`;

export class ApiError extends Error {
  readonly status: number;
  readonly fields: Record<string, string>;

  constructor(status: number, message: string, fields: Record<string, string> = {}) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

async function send<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(API + path, {
      method,
      credentials: "include",
      headers: {
        "x-requested-with": "umc",
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "The server can't be reached. Check your connection.");
  }
  if (response.status === 204) return undefined as T;
  const answer = (await response.json().catch(() => null)) as (T & Partial<ErrorBody>) | null;
  if (response.ok && answer !== null) return answer;
  const { message, fields } = answer?.error ?? {};
  throw new ApiError(
    response.status,
    message ?? `The server gave an answer that makes no sense (${response.status}).`,
    fields,
  );
}

export const api = {
  get: <T>(path: string) => send<T>("GET", path),
  post: <T>(path: string, body: unknown = {}) => send<T>("POST", path, body),
  put: <T>(path: string, body: unknown) => send<T>("PUT", path, body),
  patch: <T>(path: string, body: unknown) => send<T>("PATCH", path, body),
  delete: <T = void>(path: string) => send<T>("DELETE", path),
};

export const messageOf = (error: unknown) =>
  error instanceof ApiError ? error.message : "Something went wrong. Reload the page.";

/** Discord sends the person back to this page of the dashboard. */
export const loginUrl = (page = location.pathname + location.search) =>
  `${API}/auth/login?${new URLSearchParams({ page })}`;
