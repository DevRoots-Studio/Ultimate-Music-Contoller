import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function findWorkspaceRoot() {
  let directory = PACKAGE_ROOT;
  while (!fs.existsSync(path.join(directory, "pnpm-workspace.yaml"))) {
    const parent = path.dirname(directory);
    if (parent === directory) return process.cwd();
    directory = parent;
  }
  return directory;
}

/** The repository, wherever the process was started from. */
export const WORKSPACE_ROOT = findWorkspaceRoot();

/** Everything the system writes: databases, backups and downloaded tools. */
export const DATA_DIR = path.resolve(WORKSPACE_ROOT, process.env.UMC_DATA_DIR || "database");
export const DATABASE_DIR = path.join(DATA_DIR, "sqlite");
export const BACKUP_DIR = path.join(DATA_DIR, "backups");
export const TOOLS_DIR = path.join(DATA_DIR, "tools");

export const MIGRATIONS_DIR = path.join(PACKAGE_ROOT, "migrations");
export const EMOJI_DIR = path.join(PACKAGE_ROOT, "assets", "emojis");

/** Resolves a path from the environment against the repository, not the current folder. */
export function resolveFromRoot(value) {
  return value ? path.resolve(WORKSPACE_ROOT, value) : null;
}
