import crypto from "crypto";
import KeyringProvider from "./KeyringProvider.js";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const ENVELOPE_VERSION = "v1";
const TOKEN_AAD = "discord-bot-token";

function zeroBuffer(buffer) {
  if (Buffer.isBuffer(buffer)) {
    buffer.fill(0);
  }
}

class SecretManager {
  getCurrentTokenKeyVersion() {
    return KeyringProvider.getTokenEncryptionCurrentVersion();
  }

  createFingerprint(secret) {
    return KeyringProvider.createFingerprint(secret);
  }

  buildTokenSecretPayload(secret) {
    const keyVersion = this.getCurrentTokenKeyVersion();
    const encryptedToken = this.encryptTokenSecret(secret, keyVersion);

    return {
      encryptedToken,
      tokenKeyVersion: keyVersion,
      tokenFingerprint: this.createFingerprint(secret),
    };
  }

  encryptTokenSecret(secret, keyVersion = this.getCurrentTokenKeyVersion()) {
    const key = KeyringProvider.getTokenEncryptionKey(keyVersion);
    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipheriv(ALGORITHM, key, iv, {
      authTagLength: AUTH_TAG_LENGTH,
    });
    const plaintext = Buffer.from(String(secret), "utf8");

    try {
      cipher.setAAD(Buffer.from(TOKEN_AAD, "utf8"));
      const encrypted = Buffer.concat([
        cipher.update(plaintext),
        cipher.final(),
      ]);
      const tag = cipher.getAuthTag();

      return [
        ENVELOPE_VERSION,
        iv.toString("base64"),
        tag.toString("base64"),
        encrypted.toString("base64"),
      ].join(":");
    } finally {
      zeroBuffer(key);
      zeroBuffer(iv);
      zeroBuffer(plaintext);
    }
  }

  decryptTokenSecret(encryptedSecret, keyVersion) {
    const [version, ivB64, tagB64, payloadB64] = String(encryptedSecret).split(
      ":",
      4,
    );

    if (
      version !== ENVELOPE_VERSION ||
      !ivB64 ||
      !tagB64 ||
      !payloadB64 ||
      !keyVersion
    ) {
      throw new Error("Invalid encrypted token envelope");
    }

    const key = KeyringProvider.getTokenEncryptionKey(keyVersion);
    const iv = Buffer.from(ivB64, "base64");
    const tag = Buffer.from(tagB64, "base64");
    const payload = Buffer.from(payloadB64, "base64");
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv, {
      authTagLength: AUTH_TAG_LENGTH,
    });

    try {
      decipher.setAAD(Buffer.from(TOKEN_AAD, "utf8"));
      decipher.setAuthTag(tag);
      const decrypted = Buffer.concat([
        decipher.update(payload),
        decipher.final(),
      ]);
      return decrypted.toString("utf8");
    } finally {
      zeroBuffer(key);
      zeroBuffer(iv);
      zeroBuffer(tag);
      zeroBuffer(payload);
    }
  }
}

export default new SecretManager();
