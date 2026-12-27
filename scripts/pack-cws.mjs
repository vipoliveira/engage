import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = resolve(root, "dist");
const releaseDir = resolve(root, "release");

const FORBIDDEN_BASENAMES = new Set([".DS_Store", "Thumbs.db", "desktop.ini"]);
const FORBIDDEN_DIR_NAMES = new Set([
  "tests",
  "test",
  "__tests__",
  "coverage",
  "node_modules",
  ".vite",
  ".git",
]);
const FORBIDDEN_EXTENSIONS = [".map", ".ts", ".tsx", ".mts", ".cts"];
const FORBIDDEN_NAME_PATTERNS = [
  /\.test\./i,
  /\.spec\./i,
  /^vitest/i,
  /^tsconfig/i,
];

function fail(message) {
  console.error(message);
  process.exit(1);
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    stdio: "inherit",
    ...options,
  });
  if (result.error) {
    fail(`Failed to run ${command}: ${result.error.message}`);
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
  return result;
}

function walkFiles(dir, files = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(fullPath, files);
      continue;
    }
    if (entry.isFile() || entry.isSymbolicLink()) {
      files.push(fullPath);
    }
  }
  return files;
}

function relativePosix(from, to) {
  return relative(from, to).split("\\").join("/");
}

function isForbidden(relativePath) {
  const parts = relativePath.split("/");
  const basename = parts[parts.length - 1] ?? "";
  if (FORBIDDEN_BASENAMES.has(basename)) {
    return `${relativePath} (OS metadata)`;
  }
  if (parts.some((part) => FORBIDDEN_DIR_NAMES.has(part))) {
    return `${relativePath} (dev/test directory)`;
  }
  if (FORBIDDEN_EXTENSIONS.some((ext) => basename.endsWith(ext))) {
    return `${relativePath} (source map or source file)`;
  }
  if (FORBIDDEN_NAME_PATTERNS.some((pattern) => pattern.test(basename))) {
    return `${relativePath} (test or tooling artifact)`;
  }
  return null;
}

function assertZipTool() {
  const probe = spawnSync("zip", ["-v"], { encoding: "utf8" });
  if (probe.error || probe.status !== 0) {
    fail("The `zip` command is required to create the Chrome Web Store archive.");
  }
}

console.log("Running clean production build...");
run("npm", ["run", "build"]);

if (!existsSync(dist) || !statSync(dist).isDirectory()) {
  fail("dist/ is missing after the production build.");
}

const absoluteFiles = walkFiles(dist);
const relativeFiles = absoluteFiles
  .map((file) => relativePosix(dist, file))
  .sort((a, b) => a.localeCompare(b));

if (relativeFiles.length === 0) {
  fail("dist/ is empty after the production build.");
}

const problems = relativeFiles.map(isForbidden).filter(Boolean);
if (!relativeFiles.includes("manifest.json")) {
  problems.push("manifest.json is missing from the dist/ root");
}
if (problems.length > 0) {
  fail(
    [
      "dist/ is not clean for Chrome Web Store packaging:",
      ...problems.map((problem) => `  - ${problem}`),
    ].join("\n"),
  );
}

const manifestPath = join(dist, "manifest.json");
let manifest;
try {
  manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
} catch (error) {
  fail(`Could not read dist/manifest.json: ${error instanceof Error ? error.message : error}`);
}

const version = typeof manifest.version === "string" ? manifest.version.trim() : "";
if (!version) {
  fail("dist/manifest.json is missing a version string.");
}

assertZipTool();
mkdirSync(releaseDir, { recursive: true });

const zipPath = join(releaseDir, `engage-cws-v${version}.zip`);
rmSync(zipPath, { force: true });

const zipResult = spawnSync("zip", ["-X", "-q", zipPath, ...relativeFiles], {
  cwd: dist,
  encoding: "utf8",
});
if (zipResult.error) {
  fail(`Failed to create zip: ${zipResult.error.message}`);
}
if (zipResult.status !== 0) {
  fail(zipResult.stderr?.trim() || "zip failed while creating the Chrome Web Store archive.");
}

const zipStat = statSync(zipPath);
const sizeKb = (zipStat.size / 1024).toFixed(1);

console.log(`Chrome Web Store package: ${zipPath}`);
console.log(`Size: ${sizeKb} KB (${zipStat.size} bytes)`);
console.log("Contents:");
for (const file of relativeFiles) {
  console.log(`  ${file}`);
}
