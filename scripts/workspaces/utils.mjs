import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const PROJECT_ROOT = path.resolve(__dirname, "../..");
export const NPM_COMMAND = process.platform === "win32" ? "npm.cmd" : "npm";

export const WORKSPACES = {
  backend: {
    cwd: PROJECT_ROOT,
    label: "backend",
  },
  bot: {
    cwd: PROJECT_ROOT,
    label: "bot",
  },
  api: {
    cwd: path.join(PROJECT_ROOT, "src/api"),
    label: "api",
  },
  dashboard: {
    cwd: path.join(PROJECT_ROOT, "src/dashboard"),
    label: "dashboard",
  },
};

export function getWorkspace(name) {
  const workspace = WORKSPACES[name];
  if (!workspace) {
    throw new Error(
      `Unknown workspace "${name}". Expected one of: ${Object.keys(WORKSPACES).join(", ")}.`,
    );
  }

  return workspace;
}

export function assertWorkspacePackage(name) {
  const workspace = getWorkspace(name);
  const packageJsonPath = path.join(workspace.cwd, "package.json");
  if (!fs.existsSync(packageJsonPath)) {
    throw new Error(`Workspace "${name}" is missing ${packageJsonPath}.`);
  }

  return workspace;
}

function pipeWithPrefix(readable, writable, prefix) {
  let pending = "";

  readable.setEncoding("utf8");
  readable.on("data", (chunk) => {
    pending += chunk;
    const lines = pending.split(/\r?\n/);
    pending = lines.pop() ?? "";
    for (const line of lines) {
      writable.write(`${prefix}${line}\n`);
    }
  });

  readable.on("end", () => {
    if (pending) {
      writable.write(`${prefix}${pending}\n`);
      pending = "";
    }
  });
}

function quoteWindowsArg(value) {
  const normalized = String(value);
  if (/^[A-Za-z0-9_./:=+-]+$/.test(normalized)) {
    return normalized;
  }

  return `"${normalized
    .replace(/(\\*)"/g, "$1$1\\\"")
    .replace(/(\\+)$/g, "$1$1")}"`;
}

export function runWorkspaceCommand(name, args, options = {}) {
  const workspace = assertWorkspacePackage(name);
  const usePrefixes = Boolean(options.prefixOutput);
  const stdio = usePrefixes ? ["inherit", "pipe", "pipe"] : "inherit";
  const prefix = `[${workspace.label}] `;
  const spawnCommand = process.platform === "win32" ? process.env.ComSpec || "cmd.exe" : NPM_COMMAND;
  const spawnArgs =
    process.platform === "win32"
      ? ["/d", "/s", "/c", `"${[NPM_COMMAND, ...args].map(quoteWindowsArg).join(" ")}"`]
      : args;
  const child = spawn(spawnCommand, spawnArgs, {
    cwd: workspace.cwd,
    env: {
      ...process.env,
      FORCE_COLOR: process.env.FORCE_COLOR || "1",
    },
    stdio,
    shell: false,
    windowsVerbatimArguments: process.platform === "win32",
  });

  if (usePrefixes) {
    pipeWithPrefix(child.stdout, process.stdout, prefix);
    pipeWithPrefix(child.stderr, process.stderr, prefix);
  }

  return {
    child,
    completion: new Promise((resolve, reject) => {
      child.once("error", reject);
      child.once("exit", (code, signal) => {
        if (code === 0) {
          resolve();
          return;
        }

        const reason =
          signal !== null
            ? `terminated with signal ${signal}`
            : `exited with code ${code ?? "unknown"}`;
        reject(
          new Error(
            `${workspace.label} ${reason} while running npm ${args.join(" ")}.`,
          ),
        );
      });
    }),
  };
}

export function runWorkspaceScript(name, script, extraArgs = [], options = {}) {
  return runWorkspaceCommand(name, ["run", script, "--", ...extraArgs], options);
}

export function stopChild(child) {
  if (child.exitCode !== null || child.killed) {
    return;
  }

  child.kill("SIGTERM");
}
