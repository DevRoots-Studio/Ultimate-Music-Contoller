import { runWorkspaceCommand } from "./utils.mjs";

const targets = ["api", "dashboard"];

for (const target of targets) {
  console.log(`Installing ${target} workspace dependencies...`);
  const runner = runWorkspaceCommand(target, ["install"], {
    prefixOutput: false,
  });
  await runner.completion;
}
