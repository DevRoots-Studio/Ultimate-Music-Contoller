import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { forbidden, notFound } from "@umc/core/utils/errors.js";
import type { Request, Response } from "express";
import type { Session, User } from "../contract.js";
import type { Actor } from "../http/access.js";
import { Unauthorized } from "../http/errors.js";
import { CONFIG, CORE, type ApiConfig, type Core } from "../tokens.js";
import { readCookie } from "./cookies.js";

const COOKIE = "umc_session";
const DAY = 24 * 60 * 60_000;
const LIFETIME = 30 * DAY;
/** Writing at every request would be a lot of work for a date. */
const TOUCH_EVERY = 10 * 60_000;

export interface Profile {
  id: string;
  username: string;
  globalName: string | null;
  avatarUrl: string | null;
}

interface Row {
  id: string;
  userId: string;
  username: string;
  globalName: string | null;
  avatarUrl: string | null;
  status: string;
  lastUsedAt: string;
  expiresAt: string;
}

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/**
 * Who is signed in to the dashboard. The browser has a random value in a cookie that scripts can't
 * read, the database has only its hash. Deleting the row signs that browser out at once.
 */
@Injectable()
export class Sessions {
  constructor(
    @Inject(CORE) private readonly core: Core,
    @Inject(CONFIG) private readonly config: ApiConfig,
  ) {}

  /** Remembers the person and signs this browser in. */
  start(profile: Profile, request: Request, response: Response) {
    const { db } = this.core;
    const now = new Date().toISOString();
    db.run(
      `INSERT INTO api_users
         (discord_user_id, username, global_name, avatar_url, last_login_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (discord_user_id) DO UPDATE SET
         username = excluded.username, global_name = excluded.global_name,
         avatar_url = excluded.avatar_url, last_login_at = excluded.last_login_at,
         updated_at = excluded.updated_at
       WHERE status = 'active'`,
      [profile.id, profile.username, profile.globalName, profile.avatarUrl, now, now, now],
    );
    const { status } = db.get("SELECT status FROM api_users WHERE discord_user_id = ?", [
      profile.id,
    ]);
    if (status !== "active") throw forbidden("This account was switched off.");

    db.run("DELETE FROM api_sessions WHERE datetime(expires_at) <= datetime('now')");
    const token = randomBytes(32).toString("base64url");
    const agent = request.headers["user-agent"]?.slice(0, 300) ?? null;
    const expires = new Date(Date.now() + LIFETIME);
    db.run(
      `INSERT INTO api_sessions (id, token_hash, user_id, user_agent, created_at, last_used_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [randomUUID(), hash(token), profile.id, agent, now, now, expires.toISOString()],
    );
    response.cookie(COOKIE, token, { ...this.cookieOptions, expires });
  }

  authenticate(request: Request): Actor {
    const token = readCookie(request, COOKIE);
    const row: Row | null = token
      ? this.core.db.get(
          `SELECT s.id, s.user_id AS userId, u.username, u.global_name AS globalName,
                  u.avatar_url AS avatarUrl, u.status, s.last_used_at AS lastUsedAt,
                  s.expires_at AS expiresAt
           FROM api_sessions s JOIN api_users u ON u.discord_user_id = s.user_id
           WHERE s.token_hash = ?`,
          [hash(token)],
        )
      : null;
    if (!row || row.status !== "active" || Date.parse(row.expiresAt) <= Date.now()) {
      throw new Unauthorized("Sign in first.");
    }
    if (Date.now() - Date.parse(row.lastUsedAt) > TOUCH_EVERY) {
      this.core.db.run("UPDATE api_sessions SET last_used_at = ? WHERE id = ?", [
        new Date().toISOString(),
        row.id,
      ]);
    }
    return {
      type: "user",
      id: row.userId,
      by: row.userId,
      name: row.globalName ?? row.username,
      avatarUrl: row.avatarUrl,
      sessionId: row.id,
    };
  }

  /** Signs this browser out, also when its session has already ended. */
  end(request: Request, response: Response) {
    const token = readCookie(request, COOKIE);
    if (token) this.core.db.run("DELETE FROM api_sessions WHERE token_hash = ?", [hash(token)]);
    response.clearCookie(COOKIE, this.cookieOptions);
  }

  list(userId: string, currentId: string): Session[] {
    return this.core.db
      .all(
        `SELECT id, user_agent AS userAgent, created_at AS createdAt, last_used_at AS lastUsedAt
         FROM api_sessions WHERE user_id = ? AND datetime(expires_at) > datetime('now')
         ORDER BY last_used_at DESC`,
        [userId],
      )
      .map((row: Omit<Session, "isCurrent">) => ({ ...row, isCurrent: row.id === currentId }));
  }

  endOne(userId: string, id: string) {
    const { changes } = this.core.db.run("DELETE FROM api_sessions WHERE id = ? AND user_id = ?", [
      id,
      userId,
    ]);
    if (changes === 0) throw notFound("That sign-in has already ended.");
  }

  users(): User[] {
    return this.core.db
      .all(
        `SELECT u.discord_user_id AS id, COALESCE(u.global_name, u.username) AS name,
                u.avatar_url AS avatarUrl, u.status, u.last_login_at AS lastLoginAt,
                (SELECT COUNT(*) FROM subscriptions s WHERE s.owner_user_id = u.discord_user_id) AS subscriptions,
                (SELECT COUNT(*) FROM api_sessions a WHERE a.user_id = u.discord_user_id
                   AND datetime(a.expires_at) > datetime('now')) AS sessions
         FROM api_users u ORDER BY u.last_login_at DESC`,
      )
      .map(({ status, ...row }: Omit<User, "isSystemOwner" | "disabled"> & { status: string }) => ({
        ...row,
        disabled: status !== "active",
        isSystemOwner: this.core.access.isSystemOwner(row.id),
      }));
  }

  /** Switching someone off signs them out everywhere. */
  setDisabled(userId: string, disabled: boolean, by: string) {
    if (disabled && this.core.access.isSystemOwner(userId)) {
      throw forbidden("A system owner can't be switched off. Remove them in the settings first.");
    }
    const { changes } = this.core.db.run(
      "UPDATE api_users SET status = ?, updated_at = ? WHERE discord_user_id = ?",
      [disabled ? "disabled" : "active", new Date().toISOString(), userId],
    );
    if (changes === 0) throw notFound("This person has never signed in.");
    if (disabled) this.core.db.run("DELETE FROM api_sessions WHERE user_id = ?", [userId]);
    this.core.audit.log({
      category: "high",
      action: disabled ? "Dashboard user switched off" : "Dashboard user switched on",
      by,
      details: { userId },
    });
  }

  private get cookieOptions() {
    return {
      httpOnly: true,
      sameSite: "lax" as const,
      secure: this.config.isSecure,
      path: "/api",
    };
  }
}
