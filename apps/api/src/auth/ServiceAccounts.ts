import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import KeyringProvider from "@umc/core/security/KeyringProvider.js";
import { conflict, notFound } from "@umc/core/utils/errors.js";
import type { Scope, ServiceAccount } from "../contract.js";
import type { Actor, ApiRequest } from "../http/access.js";
import { Unauthorized } from "../http/errors.js";
import { CONFIG, CORE, type ApiConfig, type Core } from "../tokens.js";

export const SCOPES: Scope[] = ["read", "subscriptions", "bots", "tokens", "licenses", "system"];

const ALGORITHM = "aes-256-gcm";
const PURPOSE = Buffer.from("api-service-secret");

interface Row {
  id: string;
  name: string;
  status: string;
  permissions: string;
  lastUsedAt: string | null;
  createdAt: string;
}

interface SecretRow extends Row {
  ciphertext: Buffer;
  iv: Buffer;
  tag: Buffer;
  keyVersion: number;
}

const COLUMNS = `id, name, status, permissions_json AS permissions, last_used_at AS lastUsedAt,
  created_at AS createdAt`;

const toAccount = (row: Row): ServiceAccount => ({
  id: row.id,
  name: row.name,
  scopes: scopesOf(row),
  disabled: row.status !== "active",
  createdAt: row.createdAt,
  lastUsedAt: row.lastUsedAt,
});

function scopesOf({ permissions }: Row): Scope[] {
  const saved: unknown = JSON.parse(permissions);
  return Array.isArray(saved) ? SCOPES.filter((scope) => saved.includes(scope)) : [];
}

/**
 * Programs that use the API. They sign each request with their secret (HMAC-SHA256 over
 * `timestamp.nonce.METHOD.path.body`), so the secret itself is never sent and a request that was
 * overheard can't be sent again.
 */
@Injectable()
export class ServiceAccounts {
  constructor(
    @Inject(CORE) private readonly core: Core,
    @Inject(CONFIG) private readonly config: Pick<ApiConfig, "clockSkew">,
  ) {}

  list(): ServiceAccount[] {
    return this.core.db
      .all(`SELECT ${COLUMNS} FROM api_service_accounts ORDER BY created_at DESC, id`)
      .map(toAccount);
  }

  get(id: string): ServiceAccount {
    const row = this.core.db.get(`SELECT ${COLUMNS} FROM api_service_accounts WHERE id = ?`, [id]);
    if (!row) throw notFound("That program isn't known.");
    return toAccount(row);
  }

  /** The secret is only shown here. */
  create({ id, name, scopes }: { id: string; name: string; scopes: Scope[] }, by: string | null) {
    const secret = newSecret();
    const { ciphertext, iv, tag, version } = encrypt(secret);
    const { changes } = this.core.db.run(
      `INSERT OR IGNORE INTO api_service_accounts
         (id, name, permissions_json, secret_ciphertext, secret_iv, secret_auth_tag, key_version,
          secret_fingerprint, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`,
      [id, name, JSON.stringify(scopes), ciphertext, iv, tag, version, fingerprint(secret)],
    );
    if (changes === 0) throw conflict("A program with this ID already exists.");
    this.log("Program added", id, by, { scopes });
    return { account: this.get(id), secret };
  }

  update(
    id: string,
    { name, scopes, disabled }: { name: string; scopes: Scope[]; disabled: boolean },
    by: string,
  ) {
    this.get(id);
    this.core.db.run(
      `UPDATE api_service_accounts
       SET name = ?, permissions_json = ?, status = ?, updated_at = datetime('now') WHERE id = ?`,
      [name, JSON.stringify(scopes), disabled ? "disabled" : "active", id],
    );
    this.log("Program changed", id, by, { scopes, disabled });
    return this.get(id);
  }

  /** The old secret stops working at once. */
  rotate(id: string, by: string | null) {
    this.get(id);
    const secret = newSecret();
    const { ciphertext, iv, tag, version } = encrypt(secret);
    this.core.db.run(
      `UPDATE api_service_accounts
       SET secret_ciphertext = ?, secret_iv = ?, secret_auth_tag = ?, key_version = ?,
           secret_fingerprint = ?, updated_at = datetime('now')
       WHERE id = ?`,
      [ciphertext, iv, tag, version, fingerprint(secret), id],
    );
    this.log("Program got a new secret", id, by);
    return { account: this.get(id), secret };
  }

  remove(id: string, by: string) {
    this.get(id);
    this.core.db.run("DELETE FROM api_service_accounts WHERE id = ?", [id]);
    this.log("Program deleted", id, by);
  }

  authenticate(request: ApiRequest): Actor {
    const header = (name: string) => String(request.headers[`x-service-${name}`] ?? "").trim();
    const [id, timestamp, nonce, signature] = [
      ...[header("client-id"), header("timestamp"), header("nonce"), header("signature")],
    ] as [string, string, string, string];
    const { clockSkew } = this.config;
    if (!/^\d{10,16}$/.test(timestamp) || Math.abs(Date.now() - Number(timestamp)) > clockSkew) {
      throw new Unauthorized("The timestamp is missing or too far from the time here.");
    }
    if (!/^[\w-]{16,128}$/.test(nonce)) {
      throw new Unauthorized("The nonce must have 16 to 128 letters or digits.");
    }
    const row: SecretRow | null = this.core.db.get(
      `SELECT ${COLUMNS}, secret_ciphertext AS ciphertext, secret_iv AS iv,
              secret_auth_tag AS tag, key_version AS keyVersion
       FROM api_service_accounts WHERE id = ? AND status = 'active'`,
      [id],
    );
    const text = [
      ...[timestamp, nonce, request.method, request.originalUrl],
      request.rawBody?.toString("base64url") ?? "",
    ].join(".");
    const expected = createHmac("sha256", row ? decrypt(row) : newSecret())
      .update(text)
      .digest();
    const given = Buffer.from(signature, "hex");
    if (!row || given.length !== expected.length || !timingSafeEqual(given, expected)) {
      throw new Unauthorized("The signature is wrong, or this program isn't known.");
    }
    this.useNonce(id, nonce);
    const { name, scopes } = toAccount(row);
    return { type: "service", id, by: `service:${id}`, name, scopes };
  }

  /** A request is only accepted once, for as long as its timestamp is. */
  private useNonce(id: string, nonce: string) {
    const { db } = this.core;
    db.run("DELETE FROM api_request_nonces WHERE datetime(expires_at) <= datetime('now')");
    const { changes } = db.run(
      `INSERT OR IGNORE INTO api_request_nonces (nonce, client_id, expires_at, created_at)
       VALUES (?, ?, ?, datetime('now'))`,
      [nonce, id, new Date(Date.now() + 2 * this.config.clockSkew).toISOString()],
    );
    if (changes === 0) throw new Unauthorized("This request was already sent.");
    db.run("UPDATE api_service_accounts SET last_used_at = datetime('now') WHERE id = ?", [id]);
  }

  private log(action: string, id: string, by: string | null, details = {}) {
    this.core.audit.log({ category: "high", action, by, details: { program: id, ...details } });
  }
}

const newSecret = () => randomBytes(32).toString("base64url");
const fingerprint = (secret: string) => createHash("sha256").update(secret).digest("hex");

function keyOf(version: number) {
  const names = [`API_SERVICE_SECRET_KEY_V${version}`, `TOKEN_ENCRYPTION_KEY_V${version}`];
  const material: string = KeyringProvider.getRequiredSecret(names);
  const key = Buffer.from(material, /^[0-9a-f]{64}$/i.test(material) ? "hex" : "base64");
  if (key.length !== 32) throw new Error(`${names[0]} must have 32 bytes.`);
  return key;
}

function encrypt(secret: string) {
  const name =
    KeyringProvider.getOptionalSecret("API_SERVICE_SECRET_CURRENT_VERSION") ??
    KeyringProvider.getTokenEncryptionCurrentVersion();
  const version = Number(/\d+/.exec(name)?.[0] ?? 1);
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, keyOf(version), iv).setAAD(PURPOSE);
  const ciphertext = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return { ciphertext, iv, tag: cipher.getAuthTag(), version };
}

function decrypt({ ciphertext, iv, tag, keyVersion }: SecretRow) {
  const decipher = createDecipheriv(ALGORITHM, keyOf(keyVersion), iv, { authTagLength: 16 });
  decipher.setAAD(PURPOSE).setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}
