import crypto from "node:crypto";
import { bootstrapSecurityEnvironment } from "./environment.js";

export { bootstrapSecurityEnvironment };

class KeyringProvider {
  getOptionalSecret(...names) {
    for (const name of names.flat()) {
      const value = process.env[name];
      if (typeof value === "string" && value.trim() !== "") {
        return value.trim();
      }
    }

    return null;
  }

  getRequiredSecret(...names) {
    const value = this.getOptionalSecret(...names);
    if (value) return value;

    const requestedNames = names.flat().join(", ");
    throw new Error(`Missing required secret: ${requestedNames}`);
  }

  createFingerprint(secret) {
    return crypto
      .createHash("sha256")
      .update(String(secret))
      .digest("hex");
  }

  getTokenEncryptionCurrentVersion() {
    return this.getOptionalSecret("TOKEN_ENCRYPTION_CURRENT_VERSION") || "v1";
  }

  getTokenEncryptionKey(version = this.getTokenEncryptionCurrentVersion()) {
    const secretName = `TOKEN_ENCRYPTION_KEY_${String(version).toUpperCase()}`;
    const material = this.getRequiredSecret(secretName);
    const trimmed = material.trim();

    let key;
    if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
      key = Buffer.from(trimmed, "hex");
    } else {
      key = Buffer.from(trimmed, "base64");
    }

    if (key.length !== 32) {
      throw new Error(
        `Invalid token encryption key material for ${secretName}: expected 32 bytes`,
      );
    }

    return key;
  }
}

export default new KeyringProvider();
