import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "../..");
const selfPath = path.resolve(__filename);

const scanTargets = [
  "src",
  "scripts/db",
  "scripts/validate",
  "package.json",
  "nodemon.json",
  "index.js",
];

const forbiddenPatterns = [
  {
    label: "DatabaseService reference",
    regex: /\bDatabaseService\b/,
  },
  {
    label: "legacy database/data path",
    regex: /database\/data|src\/Database\/Data/i,
  },
  {
    label: "legacy snapshot npm script",
    regex: /db:export-snapshots|db:reconcile/,
  },
];

const failures = [];

for (const relativeTarget of scanTargets) {
  const absoluteTarget = path.join(repoRoot, relativeTarget);
  if (!fs.existsSync(absoluteTarget)) {
    continue;
  }

  scanPath(absoluteTarget);
}

if (failures.length > 0) {
  console.error("Legacy storage guard failed:");
  for (const failure of failures) {
    console.error(
      `- ${failure.label}: ${path.relative(repoRoot, failure.file)}:${failure.line}`,
    );
  }
  process.exit(1);
}

console.log("no-legacy-storage-ok");

function scanPath(targetPath) {
  const stats = fs.statSync(targetPath);
  if (stats.isDirectory()) {
    for (const entry of fs.readdirSync(targetPath)) {
      scanPath(path.join(targetPath, entry));
    }
    return;
  }

  if (!isTextFile(targetPath)) {
    return;
  }

  if (path.resolve(targetPath) === selfPath) {
    return;
  }

  const content = fs.readFileSync(targetPath, "utf8");
  const lines = content.split(/\r?\n/);
  lines.forEach((line, index) => {
    for (const pattern of forbiddenPatterns) {
      if (pattern.regex.test(line)) {
        failures.push({
          label: pattern.label,
          file: targetPath,
          line: index + 1,
        });
      }
    }
  });
}

function isTextFile(targetPath) {
  const extension = path.extname(targetPath).toLowerCase();
  return [
    ".js",
    ".json",
    ".mjs",
    ".cjs",
  ].includes(extension);
}
