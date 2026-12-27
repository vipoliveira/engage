import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const scriptPath = join(repoRoot, "scripts/update.sh");

const isolatedGitEnv = {
  ...process.env,
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_SYSTEM: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
};

function git(cwd: string, args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8", env: isolatedGitEnv }).trim();
}

function storedOriginUrl(cwd: string): string {
  return git(cwd, ["config", "--local", "--get", "remote.origin.url"]);
}

function createTempRepo(originUrl: string): string {
  const dir = mkdtempSync(join(tmpdir(), "engage-update-"));
  git(dir, ["init", "-b", "main"]);
  git(dir, ["config", "user.email", "engage@example.com"]);
  git(dir, ["config", "user.name", "Engage Test"]);
  writeFileSync(join(dir, "README.md"), "temp\n");
  git(dir, ["add", "README.md"]);
  git(dir, ["commit", "-m", "init"]);
  git(dir, ["remote", "add", "origin", originUrl]);
  mkdirSync(join(dir, "scripts"));
  const copied = join(dir, "scripts/update.sh");
  writeFileSync(copied, readFileSync(scriptPath));
  chmodSync(copied, 0o755);
  return dir;
}

function runUpdate(dir: string) {
  return spawnSync("bash", [join(dir, "scripts/update.sh")], {
    cwd: tmpdir(),
    encoding: "utf8",
    env: isolatedGitEnv,
  });
}

describe("scripts/update.sh", () => {
  it("uses bash with strict mode and pt-BR update flow", () => {
    const source = readFileSync(scriptPath, "utf8");
    expect(source.startsWith("#!/usr/bin/env bash\n")).toBe(true);
    expect(source).toContain("set -euo pipefail");
    expect(source).toContain("git pull --ff-only origin main");
    expect(source).toContain("npm run build");
    expect(source).toContain("npm ci");
    expect(source).toContain("package-lock.json");
    expect(source).toContain("↻");
    expect(source).toContain("Engage");

    const syntax = spawnSync("bash", ["-n", scriptPath], { encoding: "utf8" });
    expect(syntax.status).toBe(0);
    expect(syntax.stderr).toBe("");
  });

  it("rewrites a renamed origin remote before refusing a dirty tree", () => {
    const dir = createTempRepo("https://github.com/vipoliveira/engaje.git");
    writeFileSync(join(dir, "README.md"), "dirty\n");

    const result = runUpdate(dir);

    expect(result.status).not.toBe(0);
    expect(result.stdout).toContain("vipoliveira/engage");
    expect(result.stderr).toContain("alterações locais não commitadas");
    expect(result.stderr).toContain("stash");
    expect(storedOriginUrl(dir)).toBe("https://github.com/vipoliveira/engage.git");
  });

  it("rewrites SSH remotes that still point at vipoliveira/engaje", () => {
    const dir = createTempRepo("git@github.com:vipoliveira/engaje");
    writeFileSync(join(dir, "README.md"), "dirty\n");

    const result = runUpdate(dir);

    expect(result.status).not.toBe(0);
    expect(storedOriginUrl(dir)).toBe("git@github.com:vipoliveira/engage");
  });
});
