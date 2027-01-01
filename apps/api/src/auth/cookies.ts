import type { Request } from "express";

export function readCookie(request: Request, name: string): string | null {
  for (const part of request.headers.cookie?.split(";") ?? []) {
    const [key, ...value] = part.split("=");
    if (key?.trim() !== name) continue;
    try {
      return decodeURIComponent(value.join("=").trim());
    } catch {
      return null;
    }
  }
  return null;
}
