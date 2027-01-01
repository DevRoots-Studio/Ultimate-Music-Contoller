import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { forbidden, invalid, unavailable } from "@umc/core/utils/errors.js";
import type { Request, Response } from "express";
import { z } from "zod";
import { CONFIG, CORE, type ApiConfig, type Core } from "../tokens.js";
import { readCookie } from "./cookies.js";
import type { Profile } from "./Sessions.js";

const COOKIE = "umc_login";
const TEN_MINUTES = 10 * 60_000;

const user = z.object({
  id: z.string(),
  username: z.string(),
  global_name: z.string().nullish(),
  avatar: z.string().nullish(),
});

/** A page of the dashboard. Anything that could lead to another site becomes the start page. */
const pageOf = (value: unknown) =>
  typeof value === "string" && /^\/(?![/\\])[^\s\\]{0,500}$/.test(value) ? value : "/";

/**
 * Signs people in with Discord (OAuth 2 with a code). A cookie ties the answer to the browser that
 * began, so nobody can be signed in to someone else's account with a prepared link.
 */
@Injectable()
export class DiscordLogin {
  constructor(
    @Inject(CONFIG) private readonly config: ApiConfig,
    @Inject(CORE) private readonly core: Core,
  ) {}

  /** Remembers where the person was and gives the address of Discord. */
  begin(request: Request, response: Response): string {
    const state = randomBytes(24).toString("base64url");
    const verifier = randomBytes(32).toString("base64url");
    const { discord, isMockLogin } = this.config;
    if (!discord && !isMockLogin) {
      throw unavailable(
        "Signing in isn't set up. DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET are missing.",
        null,
      );
    }
    response.cookie(COOKIE, JSON.stringify({ state, verifier, page: pageOf(request.query.page) }), {
      ...this.cookieOptions,
      maxAge: TEN_MINUTES,
    });
    if (isMockLogin) {
      const as = String(request.query.as ?? this.core.settings.ownerIds[0] ?? "");
      return `${this.callbackUrl}?${new URLSearchParams({ state, code: as })}`;
    }
    const query = new URLSearchParams({
      client_id: discord!.clientId,
      redirect_uri: this.callbackUrl,
      response_type: "code",
      scope: "identify",
      state,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      prompt: "none",
    });
    return `https://discord.com/oauth2/authorize?${query}`;
  }

  /** @returns who signed in and the page to go back to */
  async finish(request: Request, response: Response): Promise<{ profile: Profile; page: string }> {
    const started = this.readStart(request);
    response.clearCookie(COOKIE, this.cookieOptions);
    const { state, code, error } = request.query;
    if (!started || typeof state !== "string" || !isSame(state, started.state)) {
      throw forbidden("This sign-in wasn't started in this browser, or it took too long.");
    }
    if (error) throw invalid("Discord says that you didn't agree. You can try again.");
    if (typeof code !== "string" || !code) throw invalid("Discord's answer has no code.");
    const profile = this.config.isMockLogin
      ? await this.pretend(code)
      : await this.profileFor(code, started.verifier);
    return { profile, page: started.page };
  }

  /** Anyone, with the name Discord gives when it can be asked. */
  private async pretend(id: string): Promise<Profile> {
    const known = await this.core.discord.user(id).catch(() => null);
    return {
      id,
      username: known?.name ?? `user-${id.slice(-4)}`,
      globalName: null,
      avatarUrl: known?.avatarUrl ?? null,
    };
  }

  private readStart(request: Request) {
    try {
      const value = JSON.parse(readCookie(request, COOKIE) ?? "");
      const start = z.object({ state: z.string(), verifier: z.string(), page: z.string() });
      const { page, ...rest } = start.parse(value);
      return { ...rest, page: pageOf(page) };
    } catch {
      return null;
    }
  }

  private async profileFor(code: string, verifier: string): Promise<Profile> {
    const { clientId, clientSecret } = this.config.discord!;
    const answer = await ask("https://discord.com/api/v10/oauth2/token", {
      method: "POST",
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: "authorization_code",
        code,
        code_verifier: verifier,
        redirect_uri: this.callbackUrl,
      }),
    });
    const { access_token: token } = z.object({ access_token: z.string() }).parse(answer);
    const found = user.parse(
      await ask("https://discord.com/api/v10/users/@me", {
        headers: { authorization: `Bearer ${token}` },
      }),
    );
    return {
      id: found.id,
      username: found.username,
      globalName: found.global_name ?? null,
      avatarUrl: found.avatar
        ? `https://cdn.discordapp.com/avatars/${found.id}/${found.avatar}.png?size=128`
        : null,
    };
  }

  private get callbackUrl() {
    return `${this.config.publicUrl}/api/v1/auth/callback`;
  }

  private get cookieOptions() {
    return {
      httpOnly: true,
      sameSite: "lax" as const,
      secure: this.config.isSecure,
      path: "/api/v1/auth",
    };
  }
}

function isSame(left: string, right: string) {
  const [a, b] = [Buffer.from(left), Buffer.from(right)];
  return a.length === b.length && timingSafeEqual(a, b);
}

async function ask(url: string, options: RequestInit): Promise<unknown> {
  let response: globalThis.Response;
  try {
    response = await fetch(url, { ...options, signal: AbortSignal.timeout(15_000) });
  } catch (error) {
    throw unavailable("Discord can't be reached. Try again soon.", error);
  }
  if (response.status >= 500) throw unavailable("Discord has a problem. Try again soon.", null);
  if (!response.ok) throw invalid("Discord didn't accept the sign-in. Start again.");
  return response.json();
}
