import crypto from "crypto";
import fs from "fs";
import path from "path";

const ENV_FILES = [".env", ".env.local"];
let envBootstrapped = false;

function stripQuotes(value) {
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }

  return value;
}

function loadEnvFile(envPath) {
  if (!fs.existsSync(envPath)) return;

  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const separatorIndex = trimmed.indexOf("=");
    if (separatorIndex === -1) continue;

    const key = trimmed.slice(0, separatorIndex).trim();
    if (!key || process.env[key] !== undefined) continue;

    let value = trimmed.slice(separatorIndex + 1).trim();
    value = stripQuotes(value).replace(/\\n/g, "\n");
    process.env[key] = value;
  }
}

function resolveEnvSearchDirectories(startDirectory) {
  const directories = [];
  let currentDirectory = path.resolve(startDirectory);

  while (true) {
    directories.push(currentDirectory);

    if (fs.existsSync(path.join(currentDirectory, ".git"))) {
      break;
    }

    const parentDirectory = path.dirname(currentDirectory);
    if (parentDirectory === currentDirectory) {
      break;
    }

    currentDirectory = parentDirectory;
  }

  return directories;
}

export function bootstrapSecurityEnvironment() {
  if (envBootstrapped) return;

  for (const directory of resolveEnvSearchDirectories(process.cwd())) {
    for (const fileName of ENV_FILES) {
      loadEnvFile(path.resolve(directory, fileName));
    }
  }

  envBootstrapped = true;
}

class KeyringProvider {
  constructor() {
    bootstrapSecurityEnvironment();
  }

  getOptionalSecret(...names) {
    bootstrapSecurityEnvironment();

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
