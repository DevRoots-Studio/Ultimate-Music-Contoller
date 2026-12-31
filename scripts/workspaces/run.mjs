import { WORKSPACES, runWorkspaceScript, stopChild } from "./utils.mjs";

function printUsageAndExit() {
  console.error(
    `Usage: node scripts/workspaces/run.mjs <script> [workspace...] [-- <args...>]

Workspaces: ${Object.keys(WORKSPACES).join(", ")}`,
  );
  process.exit(1);
}

const [, , scriptName, ...restArgs] = process.argv;
if (!scriptName) {
  printUsageAndExit();
}

const separatorIndex = restArgs.indexOf("--");
const workspaceArgs =
  separatorIndex === -1 ? restArgs : restArgs.slice(0, separatorIndex);
const extraArgs =
  separatorIndex === -1 ? [] : restArgs.slice(separatorIndex + 1);
const targetNames =
  workspaceArgs.length > 0 ? workspaceArgs : Object.keys(WORKSPACES);

const runners = targetNames.map((name) =>
  runWorkspaceScript(name, scriptName, extraArgs, {
    prefixOutput: targetNames.length > 1,
  }),
);

let cleanedUp = false;

function cleanup() {
  if (cleanedUp) {
    return;
  }

  cleanedUp = true;
  for (const runner of runners) {
    stopChild(runner.child);
  }
}

process.on("SIGINT", () => {
  cleanup();
  process.exitCode = 130;
});

process.on("SIGTERM", () => {
  cleanup();
  process.exitCode = 143;
});

try {
  await Promise.all(runners.map((runner) => runner.completion));
} catch (error) {
  cleanup();
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
