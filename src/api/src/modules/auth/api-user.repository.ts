import SQLiteService from "../../../../shared/database/SQLiteService.js";
import type { ApiUserRecord } from "./types.js";

export class ApiUserRepository {
  findById(discordUserId: string): ApiUserRecord | null {
    const row =
      SQLiteService.get(
        `SELECT
          discord_user_id,
          username,
          global_name,
          avatar_url,
          role,
          status,
          last_login_at,
          created_at,
          updated_at
         FROM api_users
         WHERE discord_user_id = ?`,
        [discordUserId],
      ) || null;

    return row ? this.mapRow(row) : null;
  }

  listAll() {
    const rows = SQLiteService.all(
      `SELECT
        discord_user_id,
        username,
        global_name,
        avatar_url,
        role,
        status,
        last_login_at,
        created_at,
        updated_at
       FROM api_users
       ORDER BY created_at DESC, discord_user_id ASC`,
    );
    return rows.map((row) => this.mapRow(row));
  }

  upsert({
    discordUserId,
    username,
    globalName,
    avatarUrl,
    role,
    status = "active",
    lastLoginAt = new Date().toISOString(),
  }: {
    discordUserId: string;
    username: string;
    globalName: string | null;
    avatarUrl: string | null;
    role: ApiUserRecord["role"];
    status?: string;
    lastLoginAt?: string;
  }) {
    SQLiteService.run(
      `INSERT INTO api_users (
        discord_user_id,
        username,
        global_name,
        avatar_url,
        role,
        status,
        last_login_at,
        created_at,
        updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
      ON CONFLICT(discord_user_id) DO UPDATE SET
        username = excluded.username,
        global_name = excluded.global_name,
        avatar_url = excluded.avatar_url,
        role = excluded.role,
        status = excluded.status,
        last_login_at = excluded.last_login_at,
        updated_at = datetime('now')`,
      [
        discordUserId,
        username,
        globalName,
        avatarUrl,
        role,
        status,
        lastLoginAt,
      ],
    );

    return this.findById(discordUserId);
  }

  updateRole(discordUserId: string, role: ApiUserRecord["role"]) {
    SQLiteService.run(
      `UPDATE api_users
       SET role = ?,
           updated_at = datetime('now')
       WHERE discord_user_id = ?`,
      [role, discordUserId],
    );
    return this.findById(discordUserId);
  }

  mapRow(row: Record<string, unknown>): ApiUserRecord {
    return {
      discordUserId: String(row.discord_user_id),
      username: String(row.username),
      globalName:
        row.global_name == null ? null : String(row.global_name),
      avatarUrl: row.avatar_url == null ? null : String(row.avatar_url),
      role: String(row.role) as ApiUserRecord["role"],
      status: String(row.status),
      lastLoginAt:
        row.last_login_at == null ? null : String(row.last_login_at),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }
}
