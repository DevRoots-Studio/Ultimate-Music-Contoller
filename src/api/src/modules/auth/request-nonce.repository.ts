import SQLiteService from "../../../../shared/database/SQLiteService.js";

export class RequestNonceRepository {
  create({
    nonce,
    clientId,
    expiresAt,
  }: {
    nonce: string;
    clientId: string;
    expiresAt: string;
  }) {
    return SQLiteService.run(
      `INSERT INTO api_request_nonces (
        nonce,
        client_id,
        expires_at,
        created_at
      ) VALUES (?, ?, ?, datetime('now'))`,
      [nonce, clientId, expiresAt],
    );
  }

  findByNonce(nonce: string) {
    return (
      SQLiteService.get(
        `SELECT nonce, client_id, expires_at
         FROM api_request_nonces
         WHERE nonce = ?`,
        [nonce],
      ) || null
    );
  }

  deleteExpired() {
    return SQLiteService.run(
      `DELETE FROM api_request_nonces
       WHERE expires_at <= datetime('now')`,
    );
  }
}
