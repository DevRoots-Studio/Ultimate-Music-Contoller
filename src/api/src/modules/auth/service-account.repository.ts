import SQLiteService from "../../../../shared/database/SQLiteService.js";
import type { Permission } from "../../common/guards/access-control.service.js";
import type {
  ServiceAccountRecord,
  ServiceAccountSecretRecord,
} from "./types.js";

function parsePermissions(raw: string | null | undefined): Permission[] {
  if (!raw) {
    return [];
  }

  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.map((value) => String(value) as Permission)
      : [];
  } catch {
    return [];
  }
}

export class ServiceAccountRepository {
  listAll() {
    const rows = SQLiteService.all(
      `SELECT
        id,
        name,
        role,
        status,
        permissions_json,
        created_by_user_id,
        last_used_at,
        created_at,
        updated_at
       FROM api_service_accounts
       ORDER BY created_at DESC, id ASC`,
    );

    return rows.map((row) => this.mapRow(row));
  }

  findById(id: string): ServiceAccountRecord | null {
    const row =
      SQLiteService.get(
        `SELECT
          id,
          name,
          role,
          status,
          permissions_json,
          created_by_user_id,
          last_used_at,
          created_at,
          updated_at
         FROM api_service_accounts
         WHERE id = ?`,
        [id],
      ) || null;

    return row ? this.mapRow(row) : null;
  }

  findByIdWithSecret(id: string): ServiceAccountSecretRecord | null {
    const row =
      SQLiteService.get(
        `SELECT
          id,
          name,
          role,
          status,
          permissions_json,
          secret_ciphertext,
          secret_iv,
          secret_auth_tag,
          key_version,
          secret_fingerprint,
          created_by_user_id,
          last_used_at,
          created_at,
          updated_at
         FROM api_service_accounts
         WHERE id = ?`,
        [id],
      ) || null;

    return row ? this.mapSecretRow(row) : null;
  }

  create({
    id,
    name,
    role,
    status,
    permissions,
    createdByUserId,
    payload,
  }: {
    id: string;
    name: string;
    role: ServiceAccountRecord["role"];
    status: string;
    permissions: Permission[];
    createdByUserId: string | null;
    payload: {
      ciphertext: Buffer;
      iv: Buffer;
      authTag: Buffer;
      keyVersion: number;
      fingerprint: string;
    };
  }) {
    SQLiteService.run(
      `INSERT INTO api_service_accounts (
        id,
        name,
        role,
        status,
        permissions_json,
        secret_ciphertext,
        secret_iv,
        secret_auth_tag,
        key_version,
        secret_fingerprint,
        created_by_user_id,
        last_used_at,
        created_at,
        updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, datetime('now'), datetime('now'))`,
      [
        id,
        name,
        role,
        status,
        JSON.stringify(permissions),
        payload.ciphertext,
        payload.iv,
        payload.authTag,
        payload.keyVersion,
        payload.fingerprint,
        createdByUserId,
      ],
    );

    return this.findById(id);
  }

  update({
    id,
    name,
    role,
    status,
    permissions,
  }: {
    id: string;
    name: string;
    role: ServiceAccountRecord["role"];
    status: string;
    permissions: Permission[];
  }) {
    SQLiteService.run(
      `UPDATE api_service_accounts
       SET name = ?,
           role = ?,
           status = ?,
           permissions_json = ?,
           updated_at = datetime('now')
       WHERE id = ?`,
      [name, role, status, JSON.stringify(permissions), id],
    );

    return this.findById(id);
  }

  rotateSecret({
    id,
    payload,
  }: {
    id: string;
    payload: {
      ciphertext: Buffer;
      iv: Buffer;
      authTag: Buffer;
      keyVersion: number;
      fingerprint: string;
    };
  }) {
    SQLiteService.run(
      `UPDATE api_service_accounts
       SET secret_ciphertext = ?,
           secret_iv = ?,
           secret_auth_tag = ?,
           key_version = ?,
           secret_fingerprint = ?,
           updated_at = datetime('now')
       WHERE id = ?`,
      [
        payload.ciphertext,
        payload.iv,
        payload.authTag,
        payload.keyVersion,
        payload.fingerprint,
        id,
      ],
    );

    return this.findById(id);
  }

  markUsed(id: string) {
    SQLiteService.run(
      `UPDATE api_service_accounts
       SET last_used_at = datetime('now'),
           updated_at = datetime('now')
       WHERE id = ?`,
      [id],
    );
  }

  delete(id: string) {
    return SQLiteService.run(
      "DELETE FROM api_service_accounts WHERE id = ?",
      [id],
    );
  }

  private mapRow(row: Record<string, unknown>): ServiceAccountRecord {
    return {
      id: String(row.id),
      name: String(row.name),
      role: String(row.role) as ServiceAccountRecord["role"],
      status: String(row.status),
      permissions: parsePermissions(String(row.permissions_json || "[]")),
      createdByUserId:
        row.created_by_user_id == null
          ? null
          : String(row.created_by_user_id),
      lastUsedAt:
        row.last_used_at == null ? null : String(row.last_used_at),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  private mapSecretRow(row: Record<string, unknown>): ServiceAccountSecretRecord {
    return {
      ...this.mapRow(row),
      secretCiphertext: Buffer.from(row.secret_ciphertext as Buffer),
      secretIv: Buffer.from(row.secret_iv as Buffer),
      secretAuthTag: Buffer.from(row.secret_auth_tag as Buffer),
      keyVersion: Number(row.key_version),
      secretFingerprint: String(row.secret_fingerprint),
    };
  }
}
