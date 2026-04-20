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

export function bootstrapSecurityEnvironment() {
  if (envBootstrapped) return;

  for (const fileName of ENV_FILES) {
    loadEnvFile(path.resolve(process.cwd(), fileName));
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
}

export default new KeyringProvider();
