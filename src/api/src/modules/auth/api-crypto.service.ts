import crypto from "node:crypto";
import { Injectable } from "@nestjs/common";
import KeyringProvider from "../../../../shared/security/KeyringProvider.js";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const ENVELOPE_VERSION = "v1";
const SERVICE_AAD = "api-service-secret";

function zeroBuffer(buffer: Buffer | null | undefined) {
  if (buffer) {
    buffer.fill(0);
  }
}

@Injectable()
export class ApiCryptoService {
  createFingerprint(secret: string) {
    return KeyringProvider.createFingerprint(secret);
  }

  createRandomToken(bytes = 48) {
    return crypto.randomBytes(bytes).toString("base64url");
  }

  createUuid() {
    return crypto.randomUUID();
  }

  hashValue(value: string) {
    return crypto.createHash("sha256").update(value).digest("hex");
  }

  createHmac(secret: string, payload: string) {
    return crypto.createHmac("sha256", secret).update(payload).digest("hex");
  }

  timingSafeHexEqual(left: string, right: string) {
    const leftBuffer = Buffer.from(left, "hex");
    const rightBuffer = Buffer.from(right, "hex");
    if (leftBuffer.length !== rightBuffer.length) {
      return false;
    }

    return crypto.timingSafeEqual(leftBuffer, rightBuffer);
  }

  buildServiceSecretPayload(secret: string) {
    const keyVersion = this.getCurrentServiceSecretKeyVersion();
    const key = this.getServiceSecretKey(keyVersion);
    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipheriv(ALGORITHM, key, iv, {
      authTagLength: AUTH_TAG_LENGTH,
    });
    const plaintext = Buffer.from(secret, "utf8");

    try {
      cipher.setAAD(Buffer.from(SERVICE_AAD, "utf8"));
      const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
      const authTag = cipher.getAuthTag();
      const persistedIv = Buffer.from(iv);

      return {
        ciphertext,
        iv: persistedIv,
        authTag,
        keyVersion,
        fingerprint: this.createFingerprint(secret),
      };
    } finally {
      zeroBuffer(key);
      zeroBuffer(iv);
      zeroBuffer(plaintext);
    }
  }

  decryptServiceSecret(record: {
    secretCiphertext: Buffer;
    secretIv: Buffer;
    secretAuthTag: Buffer;
    keyVersion: number;
  }) {
    const key = this.getServiceSecretKey(record.keyVersion);
    const decipher = crypto.createDecipheriv(
      ALGORITHM,
      key,
      record.secretIv,
      {
        authTagLength: AUTH_TAG_LENGTH,
      },
    );

    try {
      decipher.setAAD(Buffer.from(SERVICE_AAD, "utf8"));
      decipher.setAuthTag(record.secretAuthTag);
      const decrypted = Buffer.concat([
        decipher.update(record.secretCiphertext),
        decipher.final(),
      ]);
      return decrypted.toString("utf8");
    } finally {
      zeroBuffer(key);
    }
  }

  getCurrentServiceSecretKeyVersion() {
    const configured =
      KeyringProvider.getOptionalSecret("API_SERVICE_SECRET_CURRENT_VERSION") ||
      KeyringProvider.getTokenEncryptionCurrentVersion();
    const numeric = String(configured).match(/\d+/)?.[0];
    if (!numeric) {
      throw new Error("Invalid API service secret key version.");
    }

    return Number(numeric);
  }

  private getServiceSecretKey(version: number) {
    const secretName = `API_SERVICE_SECRET_KEY_V${version}`;
    const fallbackName = `TOKEN_ENCRYPTION_KEY_V${version}`;
    const material = KeyringProvider.getOptionalSecret(secretName, fallbackName);
    if (!material) {
      throw new Error(
        `Missing required API service secret key: ${secretName} or ${fallbackName}`,
      );
    }

    const trimmed = material.trim();
    const key = /^[0-9a-fA-F]{64}$/.test(trimmed)
      ? Buffer.from(trimmed, "hex")
      : Buffer.from(trimmed, "base64");

    if (key.length !== 32) {
      throw new Error(
        `Invalid key material for ${secretName}: expected 32 bytes.`,
      );
    }

    return key;
  }
}
