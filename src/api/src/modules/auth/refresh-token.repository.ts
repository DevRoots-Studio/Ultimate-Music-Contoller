import SQLiteService from "../../../../shared/database/SQLiteService.js";
import type { RefreshTokenRecord } from "./types.js";

export class RefreshTokenRepository {
  create({
    id,
    userId,
    tokenHash,
    expiresAt,
    userAgent,
    ipAddress,
  }: {
    id: string;
    userId: string;
    tokenHash: string;
    expiresAt: string;
    userAgent: string | null;
    ipAddress: string | null;
  }) {
    SQLiteService.run(
      `INSERT INTO api_refresh_tokens (
        id,
        user_id,
        token_hash,
        expires_at,
        revoked_at,
        user_agent,
        ip_address,
        created_at
      ) VALUES (?, ?, ?, ?, NULL, ?, ?, datetime('now'))`,
      [id, userId, tokenHash, expiresAt, userAgent, ipAddress],
    );
  }

  findByHash(tokenHash: string): RefreshTokenRecord | null {
    const row =
      SQLiteService.get(
        `SELECT
          id,
          user_id,
          token_hash,
          expires_at,
          revoked_at,
          user_agent,
          ip_address,
          created_at
         FROM api_refresh_tokens
         WHERE token_hash = ?`,
        [tokenHash],
      ) || null;

    return row ? this.mapRow(row) : null;
  }

  revokeByHash(tokenHash: string) {
    return SQLiteService.run(
      `UPDATE api_refresh_tokens
       SET revoked_at = datetime('now')
       WHERE token_hash = ?
         AND revoked_at IS NULL`,
      [tokenHash],
    );
  }

  deleteExpired() {
    return SQLiteService.run(
      `DELETE FROM api_refresh_tokens
       WHERE expires_at <= datetime('now')
          OR revoked_at IS NOT NULL`,
    );
  }

  private mapRow(row: Record<string, unknown>): RefreshTokenRecord {
    return {
      id: String(row.id),
      userId: String(row.user_id),
      tokenHash: String(row.token_hash),
      expiresAt: String(row.expires_at),
      revokedAt: row.revoked_at == null ? null : String(row.revoked_at),
      userAgent: row.user_agent == null ? null : String(row.user_agent),
      ipAddress: row.ip_address == null ? null : String(row.ip_address),
      createdAt: String(row.created_at),
    };
  }
}
