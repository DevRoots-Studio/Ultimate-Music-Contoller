import fs from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";
import { WORKSPACE_ROOT } from "../paths.js";

// The first file that sets a value wins, and the real environment wins over both.
const ENV_FILES = [".env.local", ".env"];
let isLoaded = false;

/** Reads the .env files of the repository once. Tests set UMC_SKIP_ENV_FILES to stay isolated. */
export function bootstrapSecurityEnvironment() {
  if (isLoaded) return;
  isLoaded = true;
  if (process.env.UMC_SKIP_ENV_FILES === "1") return;

  for (const name of ENV_FILES) {
    const file = path.join(WORKSPACE_ROOT, name);
    if (!fs.existsSync(file)) continue;
    for (const [key, value] of Object.entries(parseEnv(fs.readFileSync(file, "utf8")))) {
      process.env[key] ??= value;
    }
  }
}

bootstrapSecurityEnvironment();
